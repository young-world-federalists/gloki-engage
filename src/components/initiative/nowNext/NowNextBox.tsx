// The issue box (PLAN.md 5.2 W1-B, 5.5.1; O1 2.4 for the frame): where the
// issue is, what this reader can do, what is true so far and what comes next.
// A pure view over progress(): every sentence of the box comes from
// services/pathway. For the people who move the issue on it adds the author
// row (MoveOnPanel).
//
// Above the heading, only when there is something to say: the live notice,
// else "Live updates are off". The catch-up words ("Since you last looked")
// open the status line, so the action keeps its place on a first visit and the
// box no taller than its budget.
// While the box changes height, what the reader works on below it stays put.
//
// The page passes what it knows better (`facts`: a secret vote's numbers from
// useSecretVote) and does the actions (`onAction`, `actionSlot`): the box
// writes nothing but moves, dates and the people who move it on.
import { Component, Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useI18n } from '../../../i18n';
import { reconnectStream } from '../../../services/ibc';
import { pageStatus } from '../../../services/liveSync';
import { isDemoDataMode } from '../../../services/dataMode';
import { useDemoLink } from '../../../hooks/useDemoMode';
import { leftStepView, progress } from '../../../services/pathway/progress';
import { resultIsOut } from '../../../services/pathway/plan';
import { everyoneVoted, isPast, nextShown, secondsMissing, voteClosedNow } from '../../../services/pathway/moveEffects';
import { BOX, SHORT, msg, msgText, msgsText } from '../../../services/pathway/progressMessages';
import type { ReadyReason } from '../../../services/pathway/messages';
import type { PathwayFormat } from '../../../services/pathway/progressMessages';
import { RESPOND_ID } from '../../mandate/respondId';
import type { ActionId, ProgressInput, ProgressView, Step } from '../../../types/pathway';
import { Button } from '../../shared';
import CatchUpLine from './CatchUpLine';
import { useCatchUp } from './useCatchUp';
import LiveNotice from './LiveNotice';
import MoveOnPanel from './MoveOnPanel';
import { heldBack, isOwnMove, openWithCapital } from './moving';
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
   * ('up': "Second it", or "This matters to me" on a short issue; 'down': "Not for me"; the same answer again undoes it).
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
  /** The page's "Share this issue", for an author whose issue waits for more people. */
  onShare?: () => Promise<void>;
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

/** The element that scrolls `el` (the page's body here), else the document's. */
function scrollerOf(el: Element): Element | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement;
}

const TYPED = 'textarea, input[type="text"], input[type="search"], input:not([type])';

/**
 * What the reader is working on below the box, in the same column: the
 * focused element, else an open form on screen with words in it. Nothing
 * beside the box (the desktop side column) moves when it grows.
 */
function workBelow(box: HTMLElement): HTMLElement | null {
  const b = box.getBoundingClientRect();
  const below = (el: Element): boolean => {
    if (box.contains(el) || !(box.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
    const r = el.getBoundingClientRect();
    return r.top >= b.bottom - 1 && r.left < b.right && r.right > b.left;
  };
  const active = document.activeElement;
  if (active instanceof HTMLElement && active !== document.body && below(active)) return active;
  for (const form of document.querySelectorAll<HTMLFormElement>('main form')) {
    const r = form.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= window.innerHeight || !below(form)) continue;
    if ([...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(TYPED)].some((f) => f.value.trim() !== '')) return form;
  }
  return null;
}

interface WorkPlace {
  work: HTMLElement;
  top: number;
}

/**
 * While the box changes (a live notice comes or goes, a count takes a second
 * line), the focused field or open form below it keeps its place on screen
 * (PLAN.md 7, "Live": under 8 px). Where it was is read just before React
 * changes the page, where it is just after, and the page scrolls by the
 * difference before anything is painted. What the browser's own scroll
 * anchoring did (it catches some of these, not all) is in that difference.
 */
class KeepWorkInPlace extends Component<{ box: HTMLElement | null; children: ReactNode }> {
  getSnapshotBeforeUpdate(): WorkPlace | null {
    const { box } = this.props;
    const work = box ? workBelow(box) : null;
    return work ? { work, top: work.getBoundingClientRect().top } : null;
  }

  componentDidUpdate(_props: unknown, _state: unknown, place: WorkPlace | null): void {
    if (!place || !place.work.isConnected) return;
    const moved = place.work.getBoundingClientRect().top - place.top;
    if (Math.abs(moved) < 1) return;
    const scroller = scrollerOf(place.work);
    if (scroller) scroller.scrollTop += moved;
  }

  render() {
    return this.props.children;
  }
}

/** Why the issue looks ready for its next step, for "Remind {first name}". */
function readyReason(input: ProgressInput, format: PathwayFormat): ReadyReason | null {
  switch (input.stage) {
    case 'problem':
      if (input.short) return { why: 'agreed', up: input.counts.seconds };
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

// The closing time in the status line, which a mover's refusal also opens with
// ("Voting closes {date}. You can end it earlier only when …").
const CLOSE_LINES = new Set(['pathway.box.voteCloses', 'pathway.box.voteClosed']);

/** The status line, without a closing time the author row says too (one date once in the box). */
function statusOf(view: ProgressView): ProgressView['status'] {
  const date = view.authorRow?.disabledReason?.params?.date;
  if (date === undefined) return view.status;
  return view.status.filter((m) => !(CLOSE_LINES.has(m.key) && m.params?.date === date));
}

/**
 * The status line on a visit that opens with news ("Since you last looked: It
 * moved to Mandate."): at the Mandate the news takes the place of "Not binding:
 * it says what the voters want done.", which the record says right under the
 * decision, so the box keeps to its height and the decision to its place.
 */
function statusWithNews(status: ProgressView['status'], news: boolean): ProgressView['status'] {
  if (!news) return status;
  return status.map((m) => (m.key === 'pathway.box.mandateStatus' ? BOX.lastStep() : m));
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
  secretChoice, secretReady, extra, remember = true, onCounts, onShare,
}: NowNextBoxProps) {
  const { t, tn } = useI18n();
  const navigate = useNavigate();
  const demoLink = useDemoLink();
  const demo = isDemoDataMode();
  const state = useProgressInput(issueId, communityId, { facts });
  const { input, format, snapshot } = state;
  // Someone else moved the issue and the page still shows the step before. (During this page's own move
  // the panel keeps its row as it is.)
  const held = heldBack(state);
  const own = isOwnMove(issueId, snapshot.liveStage) || (!!state.short && isOwnMove(issueId, 'discussion'));
  const current = boxView(state);
  const view = current && held && !own ? leftStepView(current) : current;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [boxEl, setBoxEl] = useState<HTMLElement | null>(null);
  const news = useCatchUp(state, remember);

  const counts = input?.counts ?? null;
  useEffect(() => {
    onCounts?.(counts);
  }, [onCounts, counts]);

  // "That is enough to move on.": said once when it becomes true during the visit.
  // Not when the members cannot be counted (a non-member's page): never "1 of 0 members".
  const met = !!input && input.stage === 'problem' && input.counts.members > 0
    && (input.short ? secondsMissing(input) === 0 : input.counts.seconds >= input.counts.needed);
  const wasMet = useRef<boolean | null>(null);
  useEffect(() => {
    if (!input || input.stage !== 'problem') {
      wasMet.current = null;
      return;
    }
    if (wasMet.current === false && met) {
      pageStatus.say(msgText(t, tn, input.short
        ? SHORT.mattersMet(input.counts.seconds, input.person === 'author' ? 'you' : input.short.starter)
        : BOX.problemSecondedMet(input.counts.seconds, input.counts.members)));
    }
    wasMet.current = met;
  }, [met, input, t, tn]);

  // The step on screen and the live one can be the same step of a short issue (its solutions are open
  // in both): the page takes the new one at once, with no notice.
  const caughtUp = snapshot.loadState === 'ready' && snapshot.propertiesKnown && !held && snapshot.liveStage !== snapshot.shownStage;
  const { show } = snapshot;
  useEffect(() => {
    if (caughtUp) show();
  }, [caughtUp, show]);

  // A vote that closed at its kept time turns the page to its Result with no notice (useIssueSnapshot):
  // said once through the page's status region, so a reader who does not see the page change hears it.
  const shownStep = snapshot.loadState === 'ready' ? snapshot.shownStage : null;
  const lastStep = useRef<Step | null>(null);
  useEffect(() => {
    const was = lastStep.current;
    lastStep.current = shownStep;
    if (was === 'vote' && shownStep === 'mandate' && resultIsOut(snapshot.properties, 'vote')) {
      pageStatus.say(t('council.v.closedHere', 'Voting has closed. The result shows here.'));
    }
  }, [shownStep, snapshot.properties, t]);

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
      <section ref={setBoxEl} className={styles.box} data-pathway="box" data-person={person} aria-labelledby={`${issueId}-box`}>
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
      <section ref={setBoxEl} className={styles.box} data-pathway="box" data-person={person} aria-busy="true">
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
              leftIcon={input.short && answer === 'up' ? <Check size={18} aria-hidden /> : undefined}
              loading={actionBusy}
              data-pathway="box-action"
              onClick={() => onAction('second', 'up')}
            >
              {input.short ? msgText(t, tn, SHORT.matterYes()) : t('mechanisms.problem.second', 'Second it')}
            </Button>
            <Button
              type="button"
              variant={answer === 'down' ? 'primary' : 'secondary'}
              size="lg"
              fullWidth
              aria-pressed={answer === 'down'}
              leftIcon={input.short && answer === 'down' ? <Check size={18} aria-hidden /> : undefined}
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
      case 'pledge':
        // Pledging is on the result's own page.
        return (
          <Button type="button" variant="primary" size="lg" fullWidth data-pathway="box-action"
            onClick={() => go(`/mandate/${communityId}/${issueId}#${RESPOND_ID}`)}>
            {t('council.r.pledge.button', 'Pledge to act')}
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
              : t('mandate.card.showSupport', 'I agree with the result');
        return (
          <>
            <Button type="button" variant="primary" size="lg" fullWidth loading={actionBusy} data-pathway="box-action" onClick={() => onAction(action)}>
              {label}
            </Button>
          </>
        );
      }
    }
  };

  const action = view.action ? renderAction(view.action) : null;
  const status = statusWithNews(statusOf(view), !!news.text);
  // One paragraph for the news and the status (no second line with its own gap).
  const statusLine = status.length > 0 || !!news.text;
  // "Read the mandate" ends the status line, as "Remind" does at the other steps.
  const agreed = !!input.me.agreed && input.vote.outcome === 'winner' && (view.action === 'pledge' || view.action === null);
  const readMandate = agreed || (view.action === 'backMandate' && !actionSlot?.backMandate && onAction) ? (
    <button type="button" className={styles.inlineButton} onClick={() => go(`/mandate/${communityId}/${issueId}`)}>
      {t('pathway.nowNext.readMandate', 'Read the result')}
      <ArrowRight size={16} aria-hidden="true" />
    </button>
  ) : null;
  const next = nextShown(input);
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
      ref={setBoxEl}
      className={styles.box}
      data-pathway="box"
      data-person={person}
      aria-labelledby={`${issueId}-box`}
    >
      <KeepWorkInPlace box={boxEl}>
        {top}

        <h2 id={`${issueId}-box`} ref={headingRef} tabIndex={-1} className={styles.heading}>
          {msgText(t, tn, view.heading)}
        </h2>
        {view.you && <p className={styles.you}>{msgText(t, tn, view.you)}</p>}
        {action && <div className={styles.action}>{action}</div>}

        {(statusLine || view.verifyLine) && (
          <div className={styles.statusBlock}>
            {statusLine && (
              <p className={styles.status}>
                <CatchUpLine text={news.text} />
                {/* The count first, in bold ink; then what comes next as a plain note (26 Dec 2026). */}
                {status.map((m, i) => {
                  const text = openWithCapital(msgText(t, tn, m), input.short);
                  const gap = i > 0 ? ' ' : '';
                  return view.facts.includes(m)
                    ? <Fragment key={i}>{gap}<strong className={styles.fact}>{text}</strong></Fragment>
                    : <Fragment key={i}>{gap}{text}</Fragment>;
                })}
                {/* "Remind {name}" ends the status line, unless "Get verified" follows it. */}
                {remind && !view.verifyLine && <> {remind}</>}
                {readMandate && <> {readMandate}</>}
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
            {remind && (view.verifyLine || !statusLine) && remind}
          </div>
        )}
        {readMandate && !statusLine && readMandate}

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
            addedYou={news.addedYou}
            onShare={onShare}
          />
        )}
      </KeepWorkInPlace>
    </section>
  );
}
