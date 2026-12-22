// The issue box (PLAN.md 5.2 W1-B, 5.5.1; O1 2.4 for the frame): where the
// issue is, what this reader can do, what is true so far and what comes next.
// A pure view over progress(): every sentence of the box comes from
// services/pathway. For the people who move the issue on it adds the author
// row (MoveOnPanel).
//
// Above the heading, only when there is something to say: the live notice,
// else "Live updates are off", else the catch-up line.
//
// The page passes what it knows better (`facts`: a secret vote's numbers from
// useSecretVote) and does the actions (`onAction`, `actionSlot`): the box
// writes nothing but moves, dates and the people who move it on.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useI18n } from '../../../i18n';
import { reconnectStream } from '../../../services/ibc';
import { pageStatus } from '../../../services/liveSync';
import { isDemoDataMode } from '../../../services/dataMode';
import { useDemoLink } from '../../../hooks/useDemoMode';
import { progress } from '../../../services/pathway/progress';
import { everyoneVoted, isPast, nextStep, voteClosedNow } from '../../../services/pathway/moveEffects';
import { BOX, msg, msgText, msgsText } from '../../../services/pathway/progressMessages';
import type { ReadyReason } from '../../../services/pathway/messages';
import type { PathwayFormat } from '../../../services/pathway/progressMessages';
import type { ActionId, ProgressInput, ProgressView, Step } from '../../../types/pathway';
import { Button } from '../../shared';
import CatchUpLine from './CatchUpLine';
import LiveNotice from './LiveNotice';
import MoveOnPanel from './MoveOnPanel';
import ShareMessageButton from './ShareMessageButton';
import type { VoteStarted } from './StartVoteSheet';
import { useProgressInput, type BoxFacts, type NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';

export interface NowNextBoxProps {
  issueId: string;
  communityId: string;
  /** What the page knows better: a secret vote's numbers (useSecretVote), an answer just given. */
  facts?: BoxFacts;
  /**
   * The box's primary action was pressed. 'second' comes with the answer
   * ('up': "Second it", 'down': "Not for me"; the same answer again undoes it).
   * Without a handler, 'getVerified', 'newIssueFrom' and 'join' open their
   * pages, and the other actions are not shown.
   */
  onAction?: (action: ActionId, choice?: 'up' | 'down') => void;
  /** The page's own control for an action, shown in its place (the join control, W1-E's ballot button). */
  actionSlot?: Partial<Record<ActionId, ReactNode>>;
  /** The page is doing the action (its button waits). */
  actionBusy?: boolean;
  /** Opens W1-F's problem editor ("Edit the problem" in "More for authors"). */
  onEditProblem?: () => void;
  /** After this reader moved the issue on. */
  onMoved?: (stage: Step) => void;
  /** After this reader started the vote (a secret vote's organizer starts from `started.plan`). */
  onVoteStarted?: (started: VoteStarted) => void;
  /** W1-E's secret set-up, inside "Start the vote" when Secret is chosen. */
  secretChoice?: ReactNode;
  /** W1-E: false while the secret set-up cannot go ahead. */
  secretReady?: boolean;
  /** Shown after the status (the desktop column's send row). */
  extra?: ReactNode;
  /** Keep what the reader saw for "Since you last looked" (default true). */
  remember?: boolean;
  /** Told the counts the box holds whenever they change (the page's five steps say them too): nothing more is read for it. */
  onCounts?: (counts: ProgressInput['counts'] | null) => void;
}

const RECONNECTING_SHOWN_MS = 10_000;
const CLOSED_SHOWN_MS = 3_000;

/** True once `on` has held for `ms`; false again as soon as it stops. */
function useHeldFor(on: boolean, ms: number): boolean {
  const [since, setSince] = useState<{ on: boolean; passed: boolean }>({ on: false, passed: false });
  useEffect(() => {
    if (!on) return undefined;
    const id = setTimeout(() => setSince({ on: true, passed: true }), ms);
    return () => {
      clearTimeout(id);
      setSince({ on: false, passed: false });
    };
  }, [on, ms]);
  return on && since.passed;
}

/** Why the issue looks ready for its next step, for "Remind {first name}". */
function readyReason(input: ProgressInput, format: PathwayFormat): ReadyReason | null {
  switch (input.stage) {
    case 'problem':
      return { why: 'seconded', up: input.counts.seconds, members: input.counts.members };
    case 'discussion':
    case 'proposals':
      return input.plannedUntil ? { why: 'planPassed', date: format.day(input.plannedUntil) } : null;
    case 'vote':
      if (input.vote.closesAt && (voteClosedNow(input) || isPast(input.vote.closesAt, input.now))) {
        return { why: 'votingClosed', date: format.time(input.vote.closesAt) };
      }
      return everyoneVoted(input) ? { why: 'allVoted' } : null;
    default:
      return null;
  }
}

/** The box's view, with no guess about a vote whose plan cannot be read. */
function boxView(state: NowNextState): ProgressView | null {
  if (!state.input) return null;
  const view = progress(state.input, state.format);
  if (state.votePlan.kind !== 'unreadable' || (state.stage !== 'vote' && state.stage !== 'mandate')) return view;
  const unreadable = msg('pathway.nowNext.planUnreadable', "This vote's settings could not be read, so this page cannot say how it ends.");
  return {
    ...view,
    status: [unreadable],
    remind: false,
    authorRow: view.authorRow ? { ...view.authorRow, move: view.authorRow.move, disabledReason: view.authorRow.move ? unreadable : null } : null,
  };
}

function Loading() {
  const { t } = useI18n();
  return (
    <div className={styles.bars}>
      <span className={styles.srOnly}>{t('pathway.nowNext.loading', 'Loading the issue')}</span>
      <div className={`${styles.bar} ${styles.barHeading}`} aria-hidden="true" />
      <div className={styles.bar} aria-hidden="true" />
      <div className={`${styles.bar} ${styles.barShort}`} aria-hidden="true" />
      <div className={`${styles.bar} ${styles.barAction}`} aria-hidden="true" />
    </div>
  );
}

export default function NowNextBox({
  issueId, communityId, facts, onAction, actionSlot, actionBusy, onEditProblem, onMoved, onVoteStarted,
  secretChoice, secretReady, extra, remember = true, onCounts,
}: NowNextBoxProps) {
  const { t, tn } = useI18n();
  const navigate = useNavigate();
  const demoLink = useDemoLink();
  const demo = isDemoDataMode();
  const state = useProgressInput(issueId, communityId, { facts });
  const { input, format, snapshot } = state;
  const view = boxView(state);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const counts = input?.counts ?? null;
  useEffect(() => {
    onCounts?.(counts);
  }, [onCounts, counts]);

  // "That is enough to move on.": said once when it becomes true during the visit.
  // Not when the members cannot be counted (a non-member's page): never "1 of 0 members".
  const met = !!input && input.stage === 'problem' && input.counts.members > 0 && input.counts.seconds >= input.counts.needed;
  const wasMet = useRef<boolean | null>(null);
  useEffect(() => {
    if (!input || input.stage !== 'problem') {
      wasMet.current = null;
      return;
    }
    if (wasMet.current === false && met) pageStatus.say(msgText(t, tn, BOX.problemSecondedMet(input.counts.seconds, input.counts.members)));
    wasMet.current = met;
  }, [met, input, t, tn]);

  // The event stream: off for a while, or reconnecting for over 10 s.
  const closed = useHeldFor(!demo && state.status === 'ready' && snapshot.stream === 'closed', CLOSED_SHOWN_MS);
  const reconnecting = useHeldFor(!demo && snapshot.stream === 'reconnecting', RECONNECTING_SHOWN_MS);
  const [reconnectFailed, setReconnectFailed] = useState(false);
  const [reconnectBusy, setReconnectBusy] = useState(false);
  const turnOn = async () => {
    setReconnectBusy(true);
    setReconnectFailed(false);
    try {
      await reconnectStream();
      await snapshot.refresh();
    } catch (err) {
      console.error('[NowNext] the live updates did not come back:', err);
      setReconnectFailed(true);
    } finally {
      setReconnectBusy(false);
    }
  };

  const [checking, setChecking] = useState(false);
  const checkAgain = async () => {
    setChecking(true);
    try {
      await state.reread();
    } finally {
      setChecking(false);
    }
  };

  const person = state.input?.isMover ? 'author' : 'member';

  if (state.status === 'error') {
    return (
      <section className={styles.box} data-pathway="box" data-person={person} aria-labelledby={`${issueId}-box`}>
        <h2 id={`${issueId}-box`} className={styles.srOnly}>{t('pathway.nowNext.boxName', 'Where this issue is')}</h2>
        <p className={styles.you}>
          {t('pathway.nowNext.readFailed', 'We could not read this issue just now. Your connection or the server that keeps it may be down.')}
        </p>
        <div className={styles.action}>
          <Button type="button" variant="secondary" size="lg" fullWidth loading={checking} onClick={() => void checkAgain()} data-pathway="box-action">
            {t('pathway.nowNext.tryAgain', 'Try again')}
          </Button>
        </div>
      </section>
    );
  }

  if (!view || !input) {
    return (
      <section className={styles.box} data-pathway="box" data-person={person} aria-busy="true">
        <Loading />
      </section>
    );
  }

  const go = (path: string) => navigate(demoLink(path));
  const answer = input.me.seconded;

  const renderAction = (action: ActionId): ReactNode => {
    const slot = actionSlot?.[action];
    if (slot) return <div data-pathway="box-action">{slot}</div>;
    switch (action) {
      case 'second':
        if (!onAction) return null;
        return (
          <div className={styles.pair}>
            <Button
              type="button"
              variant={answer === 'down' ? 'secondary' : 'primary'}
              size="lg"
              fullWidth
              aria-pressed={answer === 'up'}
              loading={actionBusy}
              data-pathway="box-action"
              onClick={() => onAction('second', 'up')}
            >
              {t('mechanisms.problem.second', 'Second it')}
            </Button>
            <Button
              type="button"
              variant={answer === 'down' ? 'primary' : 'secondary'}
              size="lg"
              fullWidth
              aria-pressed={answer === 'down'}
              disabled={actionBusy}
              onClick={() => onAction('second', 'down')}
            >
              {t('mechanisms.problem.notForMe', 'Not for me')}
            </Button>
          </div>
        );
      case 'getVerified':
        return (
          <Button type="button" variant="primary" size="lg" fullWidth data-pathway="box-action"
            onClick={() => (onAction ? onAction('getVerified') : go('/identity/verification'))}>
            {t('gate.getVerified', 'Get verified')}
          </Button>
        );
      case 'newIssueFrom':
        return (
          <Button type="button" variant="primary" size="lg" fullWidth data-pathway="box-action"
            onClick={() => (onAction ? onAction('newIssueFrom') : go(`/community/${communityId}/create-initiative?from=${encodeURIComponent(issueId)}`))}>
            {t('pathway.nowNext.newIssueFrom', 'Start a new issue from this one')}
          </Button>
        );
      case 'join':
        return (
          <Button type="button" variant="primary" size="lg" fullWidth data-pathway="box-action"
            onClick={() => (onAction ? onAction('join') : go(`/community/${communityId}`))}>
            {t('pathway.nowNext.join', 'Join {community}', { community: state.communityName || input.community })}
          </Button>
        );
      default: {
        if (!onAction) return null;
        const label = action === 'addCause'
          ? t('pathway.nowNext.addCause', 'Add a cause')
          : action === 'addSolution'
            ? t('pathway.nowNext.addSolution', 'Add a solution')
            : action === 'toBallot'
              ? t('pathway.nowNext.toBallot', 'Go to the ballot')
              : t('mandate.card.showSupport', 'Back this mandate');
        return (
          <>
            <Button type="button" variant="primary" size="lg" fullWidth loading={actionBusy} data-pathway="box-action" onClick={() => onAction(action)}>
              {label}
            </Button>
            {action === 'backMandate' && (
              <button type="button" className={styles.textButton} onClick={() => go(`/mandate/${communityId}/${issueId}`)}>
                {t('pathway.nowNext.readMandate', 'Read the mandate')}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </>
        );
      }
    }
  };

  const action = view.action ? renderAction(view.action) : null;
  const next = nextStep(input.stage);
  const ready = view.remind && next ? readyReason(input, format) : null;
  const onlyThem = !(snapshot.roles?.coAuthors?.length);
  const remind = ready && next ? (
    <ShareMessageButton
      kind="remindMover"
      issueId={issueId}
      communityId={communityId}
      stage={input.stage}
      firstName={state.starterFirst}
      next={next}
      ready={ready}
      onlyThem={onlyThem}
      look={view.verifyLine ? 'text' : 'inline'}
    />
  ) : null;

  // At most one strip above the heading.
  const held = snapshot.liveStage !== snapshot.shownStage;
  let top: ReactNode = null;
  if (held) {
    top = <LiveNotice state={state} onShown={() => headingRef.current?.focus()} />;
  } else if (closed) {
    top = (
      <div className={styles.strip}>
        <p className={styles.stripText}>{t('pathway.nowNext.liveOff', 'Live updates are off. This page may be out of date.')}</p>
        <button type="button" className={styles.textButton} disabled={reconnectBusy} onClick={() => void turnOn()}>
          {t('pathway.nowNext.liveOn', 'Turn them back on')}
        </button>
        {reconnectFailed && <p className={styles.errorNote}>{t('pathway.nowNext.liveOnFailed', 'That did not work. Try again.')}</p>}
      </div>
    );
  }

  return (
    <section
      className={styles.box}
      data-pathway="box"
      data-person={person}
      aria-labelledby={`${issueId}-box`}
    >
      {top}
      {/* Kept mounted under a notice, so this visit's record is worked out once. */}
      <CatchUpLine state={state} remember={remember} hidden={!!top} />

      <h2 id={`${issueId}-box`} ref={headingRef} tabIndex={-1} className={styles.heading}>
        {msgText(t, tn, view.heading)}
      </h2>
      {view.you && <p className={styles.you}>{msgText(t, tn, view.you)}</p>}
      {action && <div className={styles.action}>{action}</div>}

      {(view.status.length > 0 || view.verifyLine) && (
        <div className={styles.statusBlock}>
          {view.status.length > 0 && (
            <p className={styles.status}>
              {msgsText(t, tn, view.status)}
              {/* "Remind {name}" ends the status line, unless "Get verified" follows it. */}
              {remind && !view.verifyLine && <> {remind}</>}
            </p>
          )}
          {view.verifyLine && (
            <>
              <p className={styles.status}>{msgsText(t, tn, view.verifyLine)}</p>
              <button type="button" className={styles.textButton} onClick={() => (onAction ? onAction('getVerified') : go('/identity/verification'))}>
                {t('gate.getVerified', 'Get verified')}
              </button>
            </>
          )}
          {remind && (view.verifyLine || view.status.length === 0) && remind}
        </div>
      )}

      {extra}

      {(snapshot.checkedAt || reconnecting) && (
        <p className={styles.meta}>
          {snapshot.checkedAt && (
            <>
              <span>{t('pathway.nowNext.checkedAt', 'Checked at {time}.', { time: format.time(snapshot.checkedAt) })}</span>
              <button type="button" className={styles.metaButton} disabled={checking} onClick={() => void checkAgain()}>
                {t('pathway.nowNext.checkAgain', 'Check again')}
              </button>
            </>
          )}
          {reconnecting && <span>{t('pathway.nowNext.reconnecting', 'Reconnecting…')}</span>}
        </p>
      )}

      {view.authorRow && (
        <MoveOnPanel
          state={state}
          view={view}
          facts={facts}
          onEditProblem={onEditProblem}
          secretChoice={secretChoice}
          secretReady={secretReady}
          onMoved={onMoved}
          onVoteStarted={onVoteStarted}
        />
      )}
    </section>
  );
}
