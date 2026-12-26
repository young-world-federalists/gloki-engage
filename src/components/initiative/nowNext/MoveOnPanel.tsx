// The author row of the box (PLAN.md 5.2 W1-B, 5.5.2): the sentence, the move
// button, its inline confirmation and "More for authors". A pure view over
// progress()'s author row and moveEffects(); the only words made here are the
// ones around a move (failed, done, someone else first).
//
// Kept short, so an author's box keeps to its height (330 px English, 370
// French and Swahili): the sentence, why the move cannot be made yet, and
// "More for authors" make one paragraph above the move button. A message to the
// members is one text button that opens it (ShareMessageButton), never the
// whole message in the box.
//
// The move is the same `set_stage` the old move bar wrote, one step at a time,
// with the reader's passkey; the adapter refuses moving an uncounted secret
// vote on (SecretVoteNotCounted). After a move: the issue shows its new step,
// focus goes to the success row, then `stage_log` is appended (a failed append
// never undoes the move, and says so).
//
// Reads after the move: none of its own. The page holds the issue's reads
// while it writes (the move, its record, its planned date), then reads once
// on their events, as every page does; only if no event brought the new step
// within a few seconds does it read itself (snapshot.settle).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../../i18n';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { setInitiativeStage } from '../../../store/slices/communitiesSlice';
import { holdContract } from '../../collaboration/flows/shared/useContractSync';
import { isDemoDataMode } from '../../../services/dataMode';
import { appendStageLog, readIssuePlans, saveStagePlan } from '../../../services/contracts/issuePlan';
import { pageStatus } from '../../../services/liveSync';
import { closingTime, logEntryFor, makeStagePlan } from '../../../services/pathway/plan';
import { moveEffects, nextStep, type MoveFacts } from '../../../services/pathway/moveEffects';
import { MOVING, msgText } from '../../../services/pathway/progressMessages';
import type { ShareClose } from '../../../services/pathway/messages';
import type { Allocations } from '../../../services/pathway/ballotRule';
import type { AuthorTool, MoveId, ProgressView, StageLogEntry, StagePlanV1, Step } from '../../../types/pathway';
import { Button } from '../../shared';
import AuthorSheet from './AuthorSheet';
import { usableTools } from './authorTools';
import AddMoverSheet from './AddMoverSheet';
import CloseTimeSheet from './CloseTimeSheet';
import DateChips from './DateChips';
import { defaultPlanChip, pickedMoment, planChips, type DatePick } from './dates';
import PlanDateSheet from './PlanDateSheet';
import StartVoteSheet, { type VoteStarted } from './StartVoteSheet';
import ShareMessageButton, { ShareSheet } from './ShareMessageButton';
import { useShareMessage } from './share';
import { heartsOf, leadersOf, moveIssue, readCauses, readOpenVote, shortWords } from './reads';
import { clearOwnMove, countedBallots, isLater, logEntry, markOwnMove, moveFailure, type MoveFailure } from './moving';
import type { BoxFacts, NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';
import { inTap } from '../../../services/ibc';

export interface MoveOnPanelProps {
  state: NowNextState;
  /** progress()'s view; the panel shows nothing without `authorRow`. */
  view: ProgressView;
  /** The page's facts (a secret vote's numbers), as given to the box. */
  facts?: BoxFacts;
  /** Opens W1-F's problem editor; without it "Edit the problem" is not offered. */
  onEditProblem?: () => void;
  /** W1-E's secret set-up, shown in "Start the vote" when Secret is chosen. */
  secretChoice?: ReactNode;
  /** W1-E: false while the secret set-up cannot go ahead. */
  secretReady?: boolean;
  /** After a move went through, with the step it moved to. */
  onMoved?: (stage: Step) => void;
  /** After "Start the vote" went through (a secret vote's organizer starts from the plan). */
  onVoteStarted?: (started: VoteStarted) => void;
  /** "{starter} added you as someone who can move this issue on.": said once, in place of the sentence. */
  addedYou?: string | null;
}

type Sheet = 'menu' | 'planDate' | 'changeClose' | 'addMover' | 'tell' | 'startVote' | null;

interface Confirm {
  move: Exclude<MoveId, 'startVote'>;
  facts: MoveFacts;
  allocations: Allocations | null;
}

interface Done {
  stage: Step;
  close: ShareClose | null;
  /** The log entry that was not saved, to try again. */
  entry: StageLogEntry | null;
  /** The planned date that was not saved, to try again. */
  plan: StagePlanV1 | null;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The success row: what happened, and "Tell the members" (the message opens in a sheet). */
function MovedRow({ state, done, onRetryLog, onRetryPlan, retrying, rowRef }: {
  state: NowNextState;
  done: Done;
  onRetryLog: () => void;
  onRetryPlan: () => void;
  retrying: boolean;
  rowRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { t } = useI18n();
  return (
    <div ref={rowRef} tabIndex={-1} className={`${styles.success} ${styles.focusable}`}>
      <p className={styles.does}>
        {t('pathway.nowNext.moved', 'Moved to {stage}.', { stage: state.format.stage(done.stage) })}{' '}
        <ShareMessageButton
          kind="tellMembers"
          issueId={state.issueId}
          communityId={state.communityId}
          stage={done.stage}
          close={done.close}
          look="inline"
        />
      </p>
      {done.entry && (
        <div className={styles.statusBlock}>
          <p className={styles.warningNote}>{t('pathway.nowNext.logUnsaved', 'The move worked, but its date was not saved.')}</p>
          <button type="button" className={styles.textButton} disabled={retrying} onClick={onRetryLog}>
            {t('pathway.nowNext.tryAgain', 'Try again')}
          </button>
        </div>
      )}
      {done.plan && (
        <div className={styles.statusBlock}>
          <p className={styles.warningNote}>{t('pathway.nowNext.planDateUnsaved', 'The move worked, but the planned date was not saved.')}</p>
          <button type="button" className={styles.textButton} disabled={retrying} onClick={onRetryPlan}>
            {t('pathway.nowNext.tryAgain', 'Try again')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function MoveOnPanel({
  state, view, facts = {}, onEditProblem, secretChoice, secretReady, onMoved, onVoteStarted, addedYou,
}: MoveOnPanelProps) {
  const { t, tn } = useI18n();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const { input, format, stage } = state;
  const row = view.authorRow;

  const [sheet, setSheet] = useState<Sheet>(null);
  const [checking, setChecking] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [moving, setMoving] = useState(false);
  const [failure, setFailure] = useState<MoveFailure | null>(null);
  const [otherMoved, setOtherMoved] = useState<Step | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [planPick, setPlanPick] = useState<DatePick>({ kind: 'none' });
  const [planNow] = useState(() => Date.now());

  const moveButton = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const focusNext = useRef<'title' | 'done' | 'button' | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target === 'title') titleRef.current?.focus();
    else if (target === 'done') doneRef.current?.focus();
    else moveButton.current?.focus();
  });

  // The vote's closing time as a message names it.
  const currentClose = useMemo<ShareClose | null>(() => {
    if (state.votePlan.kind === 'plan') {
      const at = closingTime(state.votePlan.plan);
      return at ? { kind: state.votePlan.plan.rules.close, date: format.time(at) } : null;
    }
    return state.secret && facts.closesAt ? { kind: 'fixed', date: format.time(facts.closesAt) } : null;
  }, [state.votePlan, state.secret, facts.closesAt, format]);
  const tell = useShareMessage({ kind: 'tellMembers', issueId: state.issueId, communityId: state.communityId, stage, close: currentClose });

  const planTarget = confirm && (confirm.move === 'toCauses' || confirm.move === 'toSolutions') ? nextStep(stage) : null;
  const chips = useMemo(() => planChips(planNow, t), [planNow, t]);

  if (!row || !input) return null;
  const move = row.move;
  const label = move ? msgText(t, tn, MOVING.label(move)) : '';
  const next = nextStep(stage);

  /** Reads the stage and counts again, then opens the confirmation (or the start sheet). */
  const openMove = async () => {
    if (!move || !serverUrl || !publicKey || checking) return;
    setDone(null);
    setFailure(null);
    setOtherMoved(null);
    setChecking(true);
    try {
      const [plans] = await Promise.all([readIssuePlans(serverUrl, publicKey, state.issueId), state.reread()]);
      if (isLater(plans.stage, stage)) {
        const moved = plans.stage as Step;
        setOtherMoved(moved);
        pageStatus.say(t('pathway.nowNext.otherMoved', 'Someone else already moved it to {stage}.', { stage: format.stage(moved) }));
        state.snapshot.show();
        return;
      }
      if (move === 'startVote') {
        setSheet('startVote');
        return;
      }
      const moveFacts: MoveFacts = {};
      let allocations: Allocations | null = null;
      if (move === 'toSolutions') {
        const causes = await readCauses(serverUrl, publicKey, state.issueId, true);
        if (causes && state.members.length > 0) {
          moveFacts.causePeople = causes.people.filter((p) => state.members.some((m) => same(m, p))).length;
        }
      } else if ((move === 'endVote' || move === 'publish') && !state.secret) {
        const vote = await readOpenVote(serverUrl, publicKey, state.issueId, true);
        if (vote) {
          allocations = vote.allocations;
          const ballot = state.votePlan.kind === 'plan' ? state.votePlan.plan.ballot : undefined;
          const counted = countedBallots(state, vote.allocations);
          moveFacts.leaders = counted ? leadersOf(heartsOf(counted, ballot)) : null;
          moveFacts.labels = Object.fromEntries(Object.entries(vote.labels).map(([id, text]) => [id, shortWords(text)]));
        }
      }
      const target = nextStep(stage);
      setPlanPick(target === 'discussion' || target === 'proposals' ? { kind: 'chip', id: defaultPlanChip(target) } : { kind: 'none' });
      setConfirm({ move, facts: moveFacts, allocations });
      focusNext.current = 'title';
    } catch (err) {
      console.error('[NowNext] check before a move failed:', err);
      setFailure({ text: t('pathway.nowNext.checkFailed', 'We could not check the issue just now. Try again.'), unsure: false });
    } finally {
      setChecking(false);
    }
  };

  const cancel = () => {
    setConfirm(null);
    setFailure(null);
    focusNext.current = 'button';
  };

  /**
   * After the issue is at `to`: the record, the planned date, the new step on screen, focus on
   * the success row. `release` lets go of the issue's reads, held since before the move
   * (holdContract): once the writes are done, the page reads once on their events.
   */
  const afterMove = async (to: Step, allocations: Allocations | null, skipLog: boolean, release: () => void) => {
    if (!serverUrl || !publicKey) return;
    dispatch(setInitiativeStage({ initiativeId: state.issueId, stage: to }));
    const entry = logEntry(to, publicKey, new Date().toISOString(), input, state, allocations, facts);
    let entryLeft: StageLogEntry | null = null;
    if (!skipLog) {
      try {
        await appendStageLog(serverUrl, publicKey, state.issueId, entry);
      } catch (err) {
        console.error('[NowNext] stage log append failed:', err);
        entryLeft = entry;
      }
    }
    let planLeft: StagePlanV1 | null = null;
    const until = planTarget === to ? pickedMoment(planPick, chips, false) : null;
    if (typeof until === 'string') {
      const plan = makeStagePlan(to, until);
      try {
        await saveStagePlan(serverUrl, publicKey, state.issueId, plan);
      } catch (err) {
        console.error('[NowNext] planned date not saved:', err);
        planLeft = plan;
      }
    }
    release();
    await state.snapshot.settle(to);
    state.snapshot.show();
    setConfirm(null);
    setDone({ stage: to, close: null, entry: entryLeft, plan: planLeft });
    focusNext.current = 'done';
    onMoved?.(to);
  };

  const doMove = async () => {
    if (!confirm || !next || !serverUrl || !publicKey || moving) return;
    setMoving(true);
    setFailure(null);
    // The move and its record are written in a row: the page reads once, after them.
    const release = holdContract(state.issueId);
    try {
      try {
        markOwnMove(state.issueId, next);
        await moveIssue(serverUrl, publicKey, state.issueId, next);
      } catch (err) {
        clearOwnMove(state.issueId);
        setFailure(moveFailure(err, t));
        return;
      }
      await afterMove(next, confirm.allocations, false, release);
    } finally {
      release();
      setMoving(false);
    }
  };

  // "Check again" after an answer we could not read: the stage now says whether it moved.
  const checkAgain = async () => {
    if (!next || !serverUrl || !publicKey || moving) return;
    setMoving(true);
    try {
      const plans = await readIssuePlans(serverUrl, publicKey, state.issueId);
      if (plans.stage === next) {
        setFailure(null);
        const release = holdContract(state.issueId);
        try {
          await afterMove(next, confirm?.allocations ?? null, logEntryFor(plans.log, next) !== null, release);
        } finally {
          release();
        }
      } else if (isLater(plans.stage, next)) {
        clearOwnMove(state.issueId);
        setFailure(null);
        setConfirm(null);
        setOtherMoved(plans.stage);
        await state.snapshot.refresh();
        state.snapshot.show();
      } else {
        setFailure(null);
      }
    } catch (err) {
      setFailure(moveFailure(err, t));
    } finally {
      setMoving(false);
    }
  };

  const retryLog = async () => {
    if (!done?.entry || !serverUrl || !publicKey) return;
    setRetrying(true);
    try {
      await appendStageLog(serverUrl, publicKey, state.issueId, done.entry);
      setDone({ ...done, entry: null });
    } catch (err) {
      console.error('[NowNext] stage log append failed again:', err);
    } finally {
      setRetrying(false);
    }
  };
  const retryPlan = async () => {
    if (!done?.plan || !serverUrl || !publicKey) return;
    setRetrying(true);
    try {
      await saveStagePlan(serverUrl, publicKey, state.issueId, done.plan);
      // The write's event brings the read on a real issue; the demo layer sends none.
      if (isDemoDataMode()) await state.snapshot.refresh();
      setDone({ ...done, plan: null });
    } catch (err) {
      console.error('[NowNext] planned date not saved again:', err);
    } finally {
      setRetrying(false);
    }
  };

  const voteStarted = (started: VoteStarted) => {
    setDone({
      stage: 'vote',
      close: started.plan.closesAt ? { kind: started.plan.rules.close, date: format.time(started.plan.closesAt) } : null,
      entry: started.logSaved ? null : { stage: 'vote', at: started.plan.setAt, by: started.plan.setBy },
      plan: null,
    });
    focusNext.current = 'done';
    onVoteStarted?.(started);
    onMoved?.('vote');
  };

  const pickTool = (tool: AuthorTool) => {
    if (tool === 'editProblem') {
      setSheet(null);
      onEditProblem?.();
      return;
    }
    setSheet(tool === 'tellMembers' ? 'tell' : tool);
  };

  const effects = confirm ? moveEffects(confirm.move, input, confirm.facts, format) : null;
  const tools = usableTools(row.more, { canEditProblem: !!onEditProblem, isStarter: state.isStarter, canTell: !!tell.message });
  // At the Mandate the one thing left is telling the members: its button is in the row
  // (after a move the success row has it), so "More for authors" is not needed for it.
  const tellHere = stage === 'mandate' && !!tell.message && !done;
  const moreTools = tellHere || (done && stage === 'mandate') ? tools.filter((tool) => tool !== 'tellMembers') : tools;
  const whyId = `${state.issueId}-move-why`;
  const sentence = addedYou && stage !== 'mandate' ? addedYou : msgText(t, tn, row.sentence);

  return (
    <div className={styles.authorRow}>
      {done && (
        <MovedRow
          state={state}
          done={done}
          retrying={retrying}
          onRetryLog={() => void retryLog()}
          onRetryPlan={() => void retryPlan()}
          rowRef={doneRef}
        />
      )}
      {otherMoved && (
        <p className={styles.does}>
          {t('pathway.nowNext.otherMoved', 'Someone else already moved it to {stage}.', { stage: format.stage(otherMoved) })}
        </p>
      )}

      {confirm && effects ? (
        <div className={styles.confirm}>
          <h3 ref={titleRef} tabIndex={-1} className={styles.confirmTitle}>{msgText(t, tn, MOVING.title(label))}</h3>
          {effects.refusal ? (
            <p className={styles.does}>{msgText(t, tn, effects.refusal)}</p>
          ) : (
            <>
              {effects.warnings.map((w) => <p key={w.key} className={styles.warningNote}>{msgText(t, tn, w)}</p>)}
              {effects.does.map((d) => <p key={d.key} className={styles.does}>{msgText(t, tn, d)}</p>)}
              {planTarget && (
                <DateChips
                  legend={nextStep(planTarget)
                    ? t('pathway.nowNext.planLegend', 'When do you plan to move it to {next}?', { next: format.stage(nextStep(planTarget) as Step) })
                    : t('pathway.nowNext.planDate', 'Plan a date')}
                  chips={chips}
                  value={planPick}
                  onChange={setPlanPick}
                  pickLabel={t('pathway.nowNext.pickDate', 'Pick a date')}
                  fieldLabel={t('pathway.nowNext.dateField', 'Date')}
                  withTime={false}
                  noneLabel={t('pathway.nowNext.noDate', 'No date')}
                  min={new Date(planNow).toISOString()}
                  help={t('pathway.nowNext.planHelp', 'Everyone sees the date. It is a plan: nothing moves on by itself.')}
                  disabled={moving}
                />
              )}
              <p className={styles.warningNote}>{msgText(t, tn, MOVING.noReturn())}</p>
            </>
          )}
          <div className={styles.buttons}>
            <Button
              type="button"
              variant="primary"
              size="lg"
              loading={moving}
              disabled={!!effects.refusal || (planPick.kind === 'pick' && typeof pickedMoment(planPick, chips, false) !== 'string')}
              onClick={() => void inTap(doMove)}
            >
              {label}
            </Button>
            <Button type="button" variant="secondary" size="lg" disabled={moving} onClick={cancel}>
              {t('common.cancel', 'Cancel')}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* One paragraph: who moves it on, why not yet, then "More for authors" at its end.
              Right after the move to the Mandate the success row says it all. */}
          {!(done && stage === 'mandate' && moreTools.length === 0) && (
          <p className={styles.you}>
            {sentence}
            {move && row.disabledReason && (
              <>
                {' '}
                <span id={whyId}>{msgText(t, tn, row.disabledReason)}</span>
              </>
            )}
            {tellHere && (
              <>
                {' '}
                <ShareMessageButton
                  kind="tellMembers"
                  issueId={state.issueId}
                  communityId={state.communityId}
                  stage={stage}
                  close={currentClose}
                  label={t('pathway.nowNext.sendMessage', 'Send a message')}
                  look="inline"
                />
              </>
            )}
            {moreTools.length > 0 && (
              <>
                {' '}
                <button type="button" className={styles.inlineButton} onClick={() => setSheet('menu')}>
                  {t('pathway.nowNext.moreForAuthors', 'More for authors')}
                </button>
              </>
            )}
          </p>
          )}
          {move && (
            <div className={styles.action}>
              <Button
                ref={moveButton}
                type="button"
                variant="primary"
                size="md"
                fullWidth
                loading={checking}
                disabled={!!row.disabledReason}
                aria-describedby={row.disabledReason ? whyId : undefined}
                onClick={() => void openMove()}
              >
                {label}
              </Button>
            </div>
          )}
        </>
      )}

      {failure && (
        <div className={styles.statusBlock}>
          <p className={styles.errorNote} role="alert">{failure.text}</p>
          {failure.unsure && (
            <button type="button" className={styles.textButton} disabled={moving} onClick={() => void checkAgain()}>
              {t('pathway.nowNext.checkAgain', 'Check again')}
            </button>
          )}
        </div>
      )}

      <AuthorSheet
        open={sheet === 'menu'}
        onClose={() => setSheet(null)}
        tools={row.more}
        onPick={pickTool}
        hasPlan={!!input.plannedUntil}
        canEditProblem={!!onEditProblem}
        isStarter={state.isStarter}
        canTell={!!tell.message}
        atMandate={state.stage === 'mandate'}
      />
      <PlanDateSheet open={sheet === 'planDate'} onClose={() => setSheet(null)} state={state} />
      <CloseTimeSheet open={sheet === 'changeClose'} onClose={() => setSheet(null)} state={state} />
      <AddMoverSheet open={sheet === 'addMover'} onClose={() => setSheet(null)} state={state} />
      {tell.message && (
        <ShareSheet
          open={sheet === 'tell'}
          onClose={() => setSheet(null)}
          title={t('pathway.nowNext.tellMembers', 'Tell the members')}
          message={tell.message}
          membersOnly={tell.membersOnly}
        />
      )}
      <StartVoteSheet
        open={sheet === 'startVote'}
        issueId={state.issueId}
        communityId={state.communityId}
        state={state}
        onClose={() => setSheet(null)}
        onDone={() => setSheet(null)}
        onStarted={voteStarted}
        secretChoice={secretChoice}
        secretReady={secretReady}
      />
    </div>
  );
}
