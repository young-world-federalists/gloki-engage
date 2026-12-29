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
//
// A short issue opens its solutions with two moves (openSolutions.ts), under one
// hold of the reads. When only the first goes through, solutions work already:
// the row says so, and the move button says "Finish opening solutions". After a window with
// no answer the page reads the stage by itself: a closed window may have been signed.
//
// A confirmation is for the move it named when it opened: it closes once someone else moved the
// issue on. Of two movers who press together the contract accepts one: the other is told so, and
// writes no record and no date. After a lost answer nobody knows yet: the confirmation is kept
// (`lostMove`, also over "Check again" and "Cancel"), and asks to check once the move shows.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../../i18n';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { setInitiativeStage } from '../../../store/slices/communitiesSlice';
import { holdContract } from '../../collaboration/flows/shared/useContractSync';
import { isDemoDataMode } from '../../../services/dataMode';
import { appendStageLog, readIssuePlans, saveStagePlan, type IssuePlans } from '../../../services/contracts/issuePlan';
import { pageStatus } from '../../../services/liveSync';
import { closingTime, logEntryFor, makeStagePlan, resultIsOut } from '../../../services/pathway/plan';
import { isPast, moveEffects, nextStep, secondsMissing, whoseMove, type MoveFacts } from '../../../services/pathway/moveEffects';
import { datesDueFrom, datesStillLost, openedTimetable, pathStage } from '../../../services/pathway/shortPath';
import { saveOpenedTimetable } from '../../../services/contracts/timetable';
import { MOVING, SHORT, msgText } from '../../../services/pathway/progressMessages';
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
import MoveDateSheet from './MoveDateSheet';
import { openSolutions, openingSoFar } from './openSolutions';
import PlanDateSheet from './PlanDateSheet';
import StartVoteSheet, { type VoteStarted } from './StartVoteSheet';
import ShareMessageButton, { ShareSheet } from './ShareMessageButton';
import { useShareMessage } from './share';
import { heartsOf, leadersOf, moveIssue, readCauses, readOpenVote, shortWords } from './reads';
import { clearOwnMove, countedBallots, isLater, logEntry, markOwnMove, moveFailure, moveUnsure, wasRefused, type MoveFailure } from './moving';
import type { BoxFacts, NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';
import { inTap } from '../../../services/ibc';
import { useVoteRecord } from './useVoteRecord';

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
  /** The page's "Share this issue". */
  onShare?: () => Promise<void>;
}

type Sheet = 'menu' | 'planDate' | 'moveDate' | 'changeClose' | 'addMover' | 'tell' | 'startVote' | null;

interface Confirm {
  move: Exclude<MoveId, 'startVote'>;
  facts: MoveFacts;
  allocations: Allocations | null;
  /** The contract's stage when it opened: the move is the one after it, and no other. */
  from: Step;
  /** Finishing solutions: when they opened, as the record has it (null: not on record). */
  openedAt?: string | null;
}

interface Done {
  stage: Step;
  close: ShareClose | null;
  /** The log entry that was not saved, to try again. */
  entry: StageLogEntry | null;
  /** The vote's closing time stops counting after a day without that entry (pathway/voteRecord.ts). */
  closeNeedsEntry?: boolean;
  /** The planned date that was not saved, to try again. */
  plan: StagePlanV1 | null;
  /** A short issue's solutions: open, or half open (the second move is left). */
  opened?: 'open' | 'half';
  /** The time solutions opened (ms), while the dates that move along with it are not saved. */
  datesFrom?: number | null;
}

/** Causes are only counted to warn: on an issue with very many comments that read can fail, and the move goes on. */
const countable = <T,>(read: Promise<T>): Promise<T | 'unread'> =>
  read.catch((err: unknown) => {
    console.error('[NowNext] the causes could not be counted before a move:', err);
    return 'unread' as const;
  });

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** After a lost answer: how long another mover's record gets to follow their move (longer than one shared read). */
const RECORD_MS = 2500;

/** The success row: what happened, and "Tell the members" (the message opens in a sheet). */
function MovedRow({ state, done, onRetryLog, onRetryPlan, onRetryDates, retrying, rowRef }: {
  state: NowNextState;
  done: Done;
  onRetryLog: () => void;
  onRetryPlan: () => void;
  onRetryDates: () => void;
  retrying: boolean;
  rowRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { t, tn } = useI18n();
  // Someone else may finish the opening while this row still shows.
  const half = done.opened === 'half' && state.contractStage === 'discussion';
  // It may have been saved since, by itself (useVoteRecord).
  const { entry } = done;
  const unsaved = !!entry && !state.log.some((e) => e.stage === entry.stage && Date.parse(e.at) >= Date.parse(entry.at));
  return (
    <div ref={rowRef} tabIndex={-1} className={`${styles.success} ${styles.focusable}`}>
      <p className={styles.does}>
        {done.opened
          ? msgText(t, tn, half ? SHORT.halfDone() : SHORT.opened())
          : t('pathway.nowNext.moved', 'Moved to {stage}.', { stage: state.format.stage(done.stage) })}
        {/* Half open: what is left to do comes first, its button is right below. */}
        {!half && (
          <>
            {' '}
            <ShareMessageButton
              kind="tellMembers"
              issueId={state.issueId}
              communityId={state.communityId}
              stage={done.stage}
              close={done.close}
              look="inline"
            />
          </>
        )}
      </p>
      {unsaved && (
        <div className={styles.statusBlock}>
          <p className={styles.warningNote}>
            {done.closeNeedsEntry
              ? t('pathway.nowNext.startUnsaved', 'The vote has started, but its start was not recorded. The closing time depends on that record.')
              : t('pathway.nowNext.logUnsaved', 'The move worked, but its date was not saved.')}
          </p>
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
      {typeof done.datesFrom === 'number' && (
        <div className={styles.statusBlock}>
          <p className={styles.warningNote}>{msgText(t, tn, SHORT.datesUnsaved())}</p>
          <button type="button" className={styles.textButton} disabled={retrying} onClick={onRetryDates}>
            {t('pathway.nowNext.tryAgain', 'Try again')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function MoveOnPanel({
  state, view, facts = {}, onEditProblem, secretChoice, secretReady, onMoved, onVoteStarted, addedYou, onShare,
}: MoveOnPanelProps) {
  const { t, tn } = useI18n();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const { input, format, stage, contractStage, short } = state;
  const row = view.authorRow;
  useVoteRecord(state, !!row);

  const [sheet, setSheet] = useState<Sheet>(null);
  const [checking, setChecking] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [moving, setMoving] = useState(false);
  const [failure, setFailure] = useState<MoveFailure | null>(null);
  const [otherMoved, setOtherMoved] = useState<{ to: Step; from: Step } | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [planPick, setPlanPick] = useState<DatePick>({ kind: 'none' });
  const [planNow] = useState(() => Date.now());
  /** The confirmation whose answer was lost, until it is known whose move the issue made. */
  const [lostMove, setLostMove] = useState<Confirm | null>(null);

  const moveButton = useRef<HTMLButtonElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  /** How far an opening is known to have got while one of its answers is lost: the next try reads the stage first. */
  const lostAt = useRef<'problem' | 'discussion' | null>(null);
  /** How the last try of this confirmation ended: 'refused' is certain, after 'lost' the move may be this person's own. */
  const answer = useRef<'refused' | 'lost' | null>(null);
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

  /** The Result came at the vote's kept closing time: nobody moved the issue there. */
  const closedByItself = (to: Step): boolean => to === 'mandate' && resultIsOut(state.snapshot.properties, 'vote');

  const planTarget = confirm && (confirm.move === 'toCauses' || confirm.move === 'toSolutions') ? nextStep(confirm.from) : null;
  const chips = useMemo(() => planChips(planNow, t), [planNow, t]);

  // Someone else moved the issue on while a confirmation was open: it never becomes the next move's. After a
  // lost answer it stays (or comes back, if it was cancelled) for "Check again": the move may be this person's own.
  const live = state.snapshot.liveStage;
  const waiting = confirm ?? lostMove;
  if (waiting && !moving && !checking && !failure?.unsure && isLater(live, waiting.from)) {
    if (lostMove && !closedByItself(live)) {
      setConfirm(waiting);
      setFailure(moveUnsure(t));
    } else {
      setConfirm(null);
      setLostMove(null);
      setFailure(null);
      if (!failure && !closedByItself(live)) setOtherMoved({ to: live, from: waiting.from });
    }
  }

  if (!row || !input) return null;
  const move = row.move;
  // A short issue's confirmation is for the stage it opened at: once the issue is past it (someone else
  // moved it), the row below says what is left. Not while this page's own moves are on their way.
  const asking = confirm && short && !moving && !lostMove && confirm.from !== contractStage ? null : confirm;
  const opening = asking?.move === 'openSolutions' || asking?.move === 'finishSolutions' ? asking.move : null;
  // An open vote's button follows its closing time ("End the vote" or "Publish"): one move of the contract.
  const shownMove = asking && !(asking.from === 'vote' && move) ? asking.move : move;
  const label = shownMove ? msgText(t, tn, MOVING.label(shownMove)) : '';
  // The date to agree by has passed without enough people: nothing moves until more agree, so the row
  // says the two things its author can do about it.
  const stalled = !!onShare && !!short && stage === 'problem' && move === 'openSolutions' && input.counts.members > 0
    && isPast(short.agreeBy, input.now) && secondsMissing(input) > 0;

  /** Reads the stage and counts again, then opens the confirmation (or the start sheet). */
  const openMove = async () => {
    if (!move || !serverUrl || !publicKey || checking) return;
    // An answer lost at this step still counts: that move may only be on its way.
    const lost = lostMove?.from === contractStage ? lostMove : null;
    setDone(null);
    setFailure(null);
    setOtherMoved(null);
    setChecking(true);
    try {
      const [plans] = await Promise.all([readIssuePlans(serverUrl, publicKey, state.issueId), state.reread()]);
      if (isLater(plans.stage, contractStage)) {
        if (lost && !closedByItself(plans.stage as Step)) {
          setConfirm(lost);
          setFailure(moveUnsure(t));
          focusNext.current = 'title';
          return;
        }
        noteOther(plans.stage as Step, contractStage);
        state.snapshot.show();
        return;
      }
      if (move === 'startVote') {
        // Solutions opened late and the page closed before their new dates were saved: they get their days first.
        const opened = logEntryFor(plans.log, 'discussion') ?? logEntryFor(plans.log, 'proposals');
        const openedLate = short ? datesStillLost(short, opened?.at, Date.parse(input.now)) : null;
        if (openedLate !== null) {
          await saveOpenedTimetable(serverUrl, publicKey, state.issueId, openedLate);
          await state.snapshot.refresh();
          return;
        }
        setSheet('startVote');
        return;
      }
      const moveFacts: MoveFacts = {};
      let openedAt: string | null = null;
      let allocations: Allocations | null = null;
      if (move === 'toSolutions') {
        const causes = await countable(readCauses(serverUrl, publicKey, state.issueId, true));
        if (causes === 'unread') moveFacts.causes = null;
        else if (causes && state.members.length > 0) {
          moveFacts.causePeople = causes.people.filter((p) => state.members.some((m) => same(m, p))).length;
        }
      } else if (move === 'openSolutions') {
        // Null is a demo issue nobody has named a cause on yet (its part does not exist).
        const causes = await countable(readCauses(serverUrl, publicKey, state.issueId));
        moveFacts.causes = causes === 'unread' ? null : (causes?.causes ?? 0);
      } else if (move === 'finishSolutions') {
        // Whoever opened them may have left before the record or the dates were written (a closed page).
        openedAt = logEntryFor(plans.log, 'discussion')?.at ?? null;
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
      const next: Confirm = { move, facts: moveFacts, allocations, from: contractStage, openedAt };
      // The stage was just read.
      if (!lost) {
        lostAt.current = null;
        answer.current = null;
      }
      setLostMove(lost && next);
      setConfirm(next);
      focusNext.current = 'title';
    } catch (err) {
      console.error('[NowNext] check before a move failed:', err);
      setFailure({ text: t('pathway.nowNext.checkFailed', 'We could not check the issue just now. Try again.'), unsure: false });
    } finally {
      setChecking(false);
    }
  };

  /** Someone else (or this mover, on another page) got there first. */
  const otherMovedText = ({ to, from }: { to: Step; from: Step }): string =>
    // From half open to open, the step on screen is the same: say what was done.
    short && to === 'proposals' && from === 'discussion'
      ? t('council.p.move.finishedByOther', 'Someone else already finished opening solutions.')
      : t('pathway.nowNext.otherMoved', 'Someone else already moved it to {stage}.', { stage: format.stage(to) });
  const noteOther = (to: Step, from: Step) => {
    if (closedByItself(to)) return;
    setOtherMoved({ to, from });
    pageStatus.say(otherMovedText({ to, from }));
  };

  /** The contract took someone else's move: this page writes nothing, says so and shows the step. */
  const leaveToOther = async (to: Step, from: Step, release: () => void) => {
    clearOwnMove(state.issueId);
    lostAt.current = null;
    answer.current = null;
    setLostMove(null);
    setFailure(null);
    setConfirm(null);
    noteOther(to, from);
    release();
    await state.snapshot.refresh();
    state.snapshot.show();
  };

  /** Keeps how a try ended. Once an answer was lost, a later refusal may only mean that the lost one went through. */
  const noteAnswer = (err: unknown) => {
    if (wasRefused(err)) answer.current ??= 'refused';
    else if (moveFailure(err, t).unsure) {
      answer.current = 'lost';
      setLostMove(confirm);
    }
  };

  /**
   * The issue's record of a move, for telling whose it was. A mover writes it just after the move, so
   * when none is there yet it is read once more, a little later.
   */
  const withRecord = async (plans: IssuePlans, recordOf: (log: IssuePlans['log']) => StageLogEntry | null): Promise<IssuePlans> => {
    if (answer.current === 'refused' || recordOf(plans.log) || !serverUrl || !publicKey) return plans;
    await new Promise((resolve) => setTimeout(resolve, RECORD_MS));
    return readIssuePlans(serverUrl, publicKey, state.issueId);
  };

  const cancel = () => {
    // The issue has moved and the person leaves the question open: it does not come back.
    if (confirm && isLater(live, confirm.from)) {
      lostAt.current = null;
      answer.current = null;
      setLostMove(null);
    }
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
    answer.current = null;
    setLostMove(null);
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

  /** The issue is past `from` after a try that failed: the person's own move is completed, another's is left alone. */
  const settleMove = async (read: IssuePlans, asked: Confirm, to: Step, release: () => void) => {
    const recordOf = (log: IssuePlans['log']) => logEntryFor(log, to);
    const plans = await withRecord(read, recordOf);
    const at = plans.stage ?? to;
    const whose = whoseMove(answer.current ?? 'lost', recordOf(plans.log), publicKey ?? '');
    // Past the step, or a vote that closed by itself meanwhile: nothing left to complete.
    if (whose === 'other' || at !== to || (whose === 'unrecorded' && closedByItself(to))) {
      await leaveToOther(at, asked.from, release);
      return;
    }
    setFailure(null);
    await afterMove(to, asked.allocations, whose === 'mine', release);
  };

  const doMove = async () => {
    const to = confirm ? nextStep(confirm.from) : null;
    if (!confirm || !to || !serverUrl || !publicKey || moving) return;
    setMoving(true);
    setFailure(null);
    // The move and its record are written in a row: the page reads once, after them.
    const release = holdContract(state.issueId);
    try {
      try {
        markOwnMove(state.issueId, to);
        await moveIssue(serverUrl, publicKey, state.issueId, to);
      } catch (err) {
        clearOwnMove(state.issueId);
        noteAnswer(err);
        if (wasRefused(err)) {
          // Refused: most often someone else was first. The stage says so.
          const plans = await readIssuePlans(serverUrl, publicKey, state.issueId).catch(() => null);
          if (plans && isLater(plans.stage, confirm.from)) {
            await settleMove(plans, confirm, to, release);
            return;
          }
        }
        setFailure(moveFailure(err, t));
        return;
      }
      await afterMove(to, confirm.allocations, false, release);
    } catch (err) {
      // Only the reads after a refusal can throw here.
      console.error('[NowNext] check after a refused move failed:', err);
      setFailure(moveFailure(err, t));
    } finally {
      release();
      setMoving(false);
    }
  };

  // ─── A short issue's solutions ───

  /**
   * Solutions are open (`at` 'proposals') or half open ('discussion'): the record, the dates that
   * move along when they opened late (`openedAt`: the opening as the record has it, if it does),
   * the step on screen, focus on the row that says so. `made`: the move this person made, when
   * someone else made the last one.
   */
  const afterOpening = async (at: 'discussion' | 'proposals', how: { skipLog: boolean; leavesProblem: boolean; openedAt: string | null; made?: Step }, release: () => void) => {
    if (!serverUrl || !publicKey) return;
    const now = Date.now();
    lostAt.current = null;
    answer.current = null;
    setLostMove(null);
    dispatch(setInitiativeStage({ initiativeId: state.issueId, stage: at }));
    let entryLeft: StageLogEntry | null = null;
    if (!how.skipLog) {
      const entry = logEntry(how.made ?? at, publicKey, new Date(now).toISOString(), input, state, null, facts, how.leavesProblem);
      try {
        await appendStageLog(serverUrl, publicKey, state.issueId, entry);
      } catch (err) {
        console.error('[NowNext] stage log append failed:', err);
        entryLeft = entry;
      }
    }
    // Opened on time, or moved already: nothing to read or write.
    let datesFrom = short ? datesDueFrom(short, how.openedAt, now) : null;
    if (datesFrom !== null) {
      try {
        await saveOpenedTimetable(serverUrl, publicKey, state.issueId, datesFrom);
        datesFrom = null;
      } catch (err) {
        console.error('[NowNext] dates not saved after opening solutions:', err);
      }
    }
    release();
    await state.snapshot.settle(at);
    state.snapshot.show();
    setConfirm(null);
    setDone({ stage: at, close: null, entry: entryLeft, plan: null, opened: at === 'proposals' ? 'open' : 'half', datesFrom });
    focusNext.current = 'done';
    onMoved?.('proposals');
  };

  const doOpen = async () => {
    if (!asking || !opening || !serverUrl || !publicKey || moving) return;
    // The page's own events already say that someone else moved it: no passkey is asked for nothing.
    // (After a lost answer that may be this page's own move: the read below tells.)
    if (!lostAt.current && isLater(live, asking.from)) {
      setConfirm(null);
      setFailure(null);
      noteOther(live, asking.from);
      state.snapshot.show();
      return;
    }
    const from = opening === 'openSolutions' ? 'problem' : 'discussion';
    setMoving(true);
    setFailure(null);
    const release = holdContract(state.issueId);
    try {
      if (lostAt.current) {
        // An earlier window may have been signed after the last look: never the same move without reading first.
        let again = false;
        try {
          again = await showSoFar(await readIssuePlans(serverUrl, publicKey, state.issueId), asking, lostAt.current, release);
        } catch (err) {
          console.error('[NowNext] check before opening solutions again failed:', err);
          setFailure({ text: t('pathway.nowNext.checkFailed', 'We could not check the issue just now. Try again.'), unsure: false });
        }
        if (!again) return;
        setFailure(null);
      }
      const outcome = await openSolutions(async (to) => {
        markOwnMove(state.issueId, to);
        await moveIssue(serverUrl, publicKey, state.issueId, to);
      }, from);
      if (outcome.at === 'proposals') {
        await afterOpening('proposals', { skipLog: false, leavesProblem: from === 'problem', openedAt: asking.openedAt ?? null }, release);
        return;
      }
      console.error('[NowNext] opening solutions stopped:', outcome.error);
      const failed: Step = outcome.at === 'problem' ? 'discussion' : 'proposals';
      const why = moveFailure(outcome.error, t);
      noteAnswer(outcome.error);
      // Whatever went wrong, the next try reads the stage before it asks for a move again.
      lostAt.current = outcome.at;
      if (why.unsure) {
        // A closed window may have been signed: the stage says how far it got.
        try {
          await showSoFar(await readIssuePlans(serverUrl, publicKey, state.issueId), asking, outcome.at, release);
        } catch (err) {
          console.error('[NowNext] check after opening solutions failed:', err);
          clearOwnMove(state.issueId, failed);
          setFailure(why);
        }
        return;
      }
      clearOwnMove(state.issueId, failed);
      if (outcome.at === 'discussion' && from === 'problem') {
        // Not an error: solutions work already, and the rest can be done at any time.
        await afterOpening('discussion', { skipLog: false, leavesProblem: true, openedAt: null }, release);
        return;
      }
      setFailure(why);
    } finally {
      release();
      setMoving(false);
    }
  };

  /**
   * Shows how far an opening got, from the issue as just read, after an answer was lost.
   * True when nothing went through so far: only then may a move be asked for again.
   */
  const showSoFar = async (read: IssuePlans, asked: Confirm, reached: 'problem' | 'discussion', release: () => void): Promise<boolean> => {
    const from = asked.from === 'problem' ? 'problem' : 'discussion';
    let plans = read;
    let soFar = openingSoFar(plans.stage, from, reached);
    if (soFar === 'open' || soFar === 'half') {
      // The first move is this person's for certain when it went through here: only the move that failed can be another's.
      const madeFirst = from === 'problem' && reached === 'discussion';
      const failedAtFirst = from === 'problem' && !madeFirst;
      const recordOf = (log: IssuePlans['log']) => (failedAtFirst ? logEntryFor(log, 'discussion') : null) ?? logEntryFor(log, 'proposals');
      let whose: ReturnType<typeof whoseMove> = 'mine';
      if (soFar === 'open' || failedAtFirst) {
        plans = await withRecord(plans, recordOf);
        soFar = openingSoFar(plans.stage, from, reached);
        whose = whoseMove(answer.current ?? 'lost', recordOf(plans.log), publicKey ?? '');
      }
      if (whose === 'other' && !madeFirst && plans.stage) {
        await leaveToOther(plans.stage, asked.from, release);
        return false;
      }
      if (soFar === 'open' || soFar === 'half') {
        const at = soFar === 'open' ? 'proposals' : 'discussion';
        const opened = logEntryFor(plans.log, 'discussion');
        // Someone else finished what this person opened: the record gets the opening, never the finish.
        const made = whose === 'other' ? 'discussion' : at;
        if (soFar === 'half') clearOwnMove(state.issueId, 'proposals');
        setFailure(null);
        await afterOpening(at, {
          skipLog: logEntryFor(plans.log, made) !== null,
          leavesProblem: from === 'problem' && (at === 'discussion' || !opened),
          openedAt: (opened ?? logEntryFor(plans.log, at))?.at ?? null,
          made,
        }, release);
        return false;
      }
    }
    clearOwnMove(state.issueId);
    if (soFar === 'past' && plans.stage) {
      await leaveToOther(plans.stage, asked.from, release);
      return false;
    }
    setFailure(soFar === 'same'
      ? { text: msgText(t, tn, SHORT.notMoved()), unsure: false }
      : moveUnsure(t));
    return soFar === 'same';
  };

  // "Check again", when the page's own check after a lost answer failed too.
  const checkOpening = async () => {
    if (!confirm || !serverUrl || !publicKey || moving) return;
    setMoving(true);
    const release = holdContract(state.issueId);
    try {
      await showSoFar(await readIssuePlans(serverUrl, publicKey, state.issueId), confirm, lostAt.current ?? (confirm.from === 'problem' ? 'problem' : 'discussion'), release);
    } catch (err) {
      setFailure(moveFailure(err, t));
    } finally {
      release();
      setMoving(false);
    }
  };

  const retryDates = async () => {
    if (typeof done?.datesFrom !== 'number' || !serverUrl || !publicKey) return;
    setRetrying(true);
    try {
      await saveOpenedTimetable(serverUrl, publicKey, state.issueId, done.datesFrom);
      if (isDemoDataMode()) await state.snapshot.refresh();
      setDone({ ...done, datesFrom: null });
    } catch (err) {
      console.error('[NowNext] dates not saved again:', err);
    } finally {
      setRetrying(false);
    }
  };

  // "Check again" after an answer we could not read: the stage now says whether it moved.
  const checkAgain = async () => {
    const to = confirm ? nextStep(confirm.from) : null;
    if (!confirm || !to || !serverUrl || !publicKey || moving) return;
    setMoving(true);
    const release = holdContract(state.issueId);
    try {
      const plans = await readIssuePlans(serverUrl, publicKey, state.issueId);
      if (isLater(plans.stage, confirm.from)) await settleMove(plans, confirm, to, release);
      else setFailure(null);
    } catch (err) {
      setFailure(moveFailure(err, t));
    } finally {
      release();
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
      closeNeedsEntry: started.plan.v === 1 && started.plan.mode === 'open' && started.plan.closesAt !== null,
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

  const effects = asking ? moveEffects(asking.move, input, asking.facts, format) : null;
  // Finishing may still have to move the dates along: say from when the vote can start.
  const finishFrom = opening === 'finishSolutions' && short ? datesDueFrom(short, asking?.openedAt, Date.parse(input.now)) : null;
  const finishDates = finishFrom !== null && short ? openedTimetable(short, finishFrom) : null;
  // An answer was lost: another try waits until "Check again" has read how far it got (short issues).
  const mustCheck = !!opening && !!failure?.unsure;
  const tools = usableTools(row.more, { canEditProblem: !!onEditProblem, isStarter: state.isStarter, canTell: !!tell.message });
  // At the Mandate the one thing left is telling the members: its button is in the row
  // (after a move the success row has it), so "More for authors" is not needed for it.
  // The success row speaks for the step this page moved the issue to. Once the issue is past it (a vote
  // whose result showed by itself at its close, or someone else's move), it would say an old move.
  const moved = done && !isLater(stage, pathStage(done.stage, !!short)) ? done : null;
  const tellHere = stage === 'mandate' && !!row.sentence && !!tell.message && !moved;
  const moreTools = tellHere || (moved && stage === 'mandate') ? tools.filter((tool) => tool !== 'tellMembers') : tools;
  const whyId = `${state.issueId}-move-why`;
  const sentence = addedYou && stage !== 'mandate' ? addedYou : row.sentence ? msgText(t, tn, row.sentence) : null;

  return (
    <div className={styles.authorRow}>
      {moved && (
        <MovedRow
          state={state}
          done={moved}
          retrying={retrying}
          onRetryLog={() => void retryLog()}
          onRetryPlan={() => void retryPlan()}
          onRetryDates={() => void retryDates()}
          rowRef={doneRef}
        />
      )}
      {otherMoved && (
        <p className={styles.does}>
          {otherMovedText(otherMoved)}
        </p>
      )}

      {asking && effects ? (
        <div className={styles.confirm}>
          <h3 ref={titleRef} tabIndex={-1} className={styles.confirmTitle}>{msgText(t, tn, MOVING.title(label))}</h3>
          {effects.refusal ? (
            <p className={styles.does}>{msgText(t, tn, effects.refusal)}</p>
          ) : (
            <>
              {effects.warnings.map((w) => <p key={w.key} className={styles.warningNote}>{msgText(t, tn, w)}</p>)}
              {effects.does.map((d) => <p key={d.key} className={styles.does}>{msgText(t, tn, d)}</p>)}
              {finishDates && (
                <p className={styles.does}>{msgText(t, tn, SHORT.voteThen(format.time(finishDates.solutionsUntil)))}</p>
              )}
              {opening === 'openSolutions' && !isDemoDataMode() && <p className={styles.does}>{msgText(t, tn, SHORT.twoPasskeys())}</p>}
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
              disabled={!!effects.refusal || mustCheck || (planPick.kind === 'pick' && typeof pickedMoment(planPick, chips, false) !== 'string')}
              onClick={() => void inTap(opening ? doOpen : doMove)}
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
          {!((moved || !sentence) && stage === 'mandate' && moreTools.length === 0) && (
          <p className={styles.you}>
            {/* The offer of a co-author says already that this person moves it on alone, and the box keeps to its height. */}
            {!row.offerCoAuthor && sentence}
            {move && row.disabledReason && (
              <>
                {' '}
                <span id={whyId}>{msgText(t, tn, row.disabledReason)}</span>
              </>
            )}
            {stalled && <>{' '}{t('council.p.box.stalled', 'Ask more people, or give them more time.')}</>}
            {row.offerCoAuthor && (
              <>
                {' '}
                {/* Once the date has passed without enough people, the status line is long already: the button alone. */}
                {view.status.length < 2 && <>{msgText(t, tn, row.offerCoAuthor)}{' '}</>}
                <button type="button" className={styles.inlineButton} onClick={() => setSheet('addMover')}>
                  {msgText(t, tn, SHORT.coAuthorAdd())}
                </button>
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
                {row.offerCoAuthor ? ' · ' : ' '}
                <button type="button" className={styles.inlineButton} onClick={() => setSheet('menu')}>
                  {t('pathway.nowNext.moreForAuthors', 'More for authors')}
                </button>
              </>
            )}
          </p>
          )}
          {stalled && (
            <div className={styles.textActions}>
              <button type="button" className={styles.textButton} onClick={() => void onShare?.()}>
                {t('pathway.issue.share', 'Share this issue')}
              </button>
              <button type="button" className={styles.textButton} onClick={() => setSheet('moveDate')}>
                {t('council.p.date.tool', 'Move a date later')}
              </button>
            </div>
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
            <button type="button" className={styles.textButton} disabled={moving} onClick={() => void (short && (confirm?.move === 'openSolutions' || confirm?.move === 'finishSolutions') ? checkOpening() : checkAgain())}>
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
      <MoveDateSheet open={sheet === 'moveDate'} onClose={() => setSheet(null)} state={state} />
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
