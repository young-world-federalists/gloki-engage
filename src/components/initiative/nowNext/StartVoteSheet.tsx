// "Start the vote" (PLAN.md 5.2 W1-B, 5.5.2, 5.5.3): what goes on the ballot
// and what to know first (moveEffects), when voting closes, who can see the
// votes, then the move. The order of writes is 5.5.3's:
//   1. the ballot from ruleBallot with the rules in force, members read fresh;
//   2. `vote_plan` (silent), unless the issue is at the Vote by now;
//   3. `set_stage('vote')` (the mover's passkey);
//   4. the ballot again: if backings changed in between, rewrite it once;
//   5. append `stage_log` (a failure never undoes the move; the panel says so).
// Who can vote (services/pathway/voters.ts `whoAtStart`): in a members vote the plan
// also holds how many members step 1 read, and how many of them joined lately. When
// the community's kind cannot be read the vote cannot start: neither rule is guessed.
// A short issue's vote closes at its planned time, or keeps its full length when it
// starts late (`voteCloseFor`): that is the first choice and the earliest one. It is
// worked out again just before the plan is written, so a sheet left open never starts
// a vote that is too short.
// A secret vote's poll is built afterwards by W1-E's organizer from the plan.
//
// Reads after the writes: the page holds the issue's reads from the plan to the
// log, then reads once on their events (snapshot.settle reads itself only if
// no event came). Step 4 reads the backings again with the members of step 1:
// only the backings can have changed in between.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../../i18n';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { fetchCommunityMembers, setInitiativeStage } from '../../../store/slices/communitiesSlice';
import { holdContract } from '../../collaboration/flows/shared/useContractSync';
import { getMemberTimes } from '../../../services/contracts/glokiEngageCommunity';
import { PlanRefused, appendStageLog, readIssuePlans, saveBallotOnce, saveVotePlan, settleStart } from '../../../services/contracts/issuePlan';
import { MAX_SECRET_SOLUTIONS, SetUpStopped } from '../../../services/contracts/ballotSetup';
import { secretVoteOffered } from '../../../services/secretVote';
import { withVoteLock } from '../../../services/setupRuns';
import { farCloseDays } from '../../../services/pathway/farClose';
import { voteNow } from '../../../services/pathway/voteClock';
import { pageStatus } from '../../../services/liveSync';
import { isDemoDataMode } from '../../../services/dataMode';
import { voteRules, VOTE_DEFAULT_DAYS, VOTE_MIN_HOURS } from '../../../services/pathway/decisions';
import { ruleBallot, sameBallot, type BallotResult } from '../../../services/pathway/ballotRule';
import { makeVotePlan, type MakeVotePlanRefusal } from '../../../services/pathway/plan';
import { moveEffects } from '../../../services/pathway/moveEffects';
import { voteCloseFor } from '../../../services/pathway/shortPath';
import { recentAmong } from '../../../services/pathway/voters';
import { BOX, MOVING, VOTERS, msgText } from '../../../services/pathway/progressMessages';
import type { StartVoteSheetProps, VotePlan } from '../../../types/pathway';
import { Button, Modal } from '../../shared';
import FarCloseCheck from '../FarCloseCheck';
import DateChips from './DateChips';
import { inDaysAtHour, pickedMoment, type DateChip, type DatePick } from './dates';
import { moveIssue, readSolutions, readSolutionTexts, shortWords } from './reads';
import { clearOwnMove, isLater, markOwnMove, moveFailure, type MoveFailure } from './moving';
import type { NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';
import { inTap } from '../../../services/ibc';

/** How the start went, for the panel's success row. */
export interface VoteStarted {
  plan: VotePlan;
  /** The `stage_log` entry was written. */
  logSaved: boolean;
}

export interface StartVoteSheetFullProps extends StartVoteSheetProps {
  open: boolean;
  /** Closed without starting (Cancel, Escape). */
  onClose: () => void;
  state: NowNextState;
  /** After the move, before `onDone`. */
  onStarted?: (started: VoteStarted) => void;
  /** W1-E: the secret set-up can go ahead (the community's ballot papers are in). False keeps "Start the vote" waiting while Secret is chosen. */
  secretReady?: boolean;
}

const HOUR_MS = 60 * 60 * 1000;
/** The first choice of a short issue: the planned close, or the full length from now. */
const SOONEST = 'soonest';

/** A picked time as the plan keeps it: a field has no seconds, so the soonest close's own minute is that close. */
function fromSoonest(picked: string, soonest: string): string {
  const missing = Date.parse(soonest) - Date.parse(picked);
  return missing > 0 && missing < 60_000 ? soonest : picked;
}

interface Fresh {
  ballot: BallotResult;
  labels: Record<string, string>;
  /** The members it was ruled with. */
  members: string[];
  /** A members vote: how many of them joined in the last 7 days; null when not known, or for any other vote. */
  recent: number | null;
}

/** How many of `members` joined in the last 7 days; null when their join times could not be read. */
async function recentJoiners(communityId: string, members: string[]): Promise<number | null> {
  try {
    return recentAmong(members, await getMemberTimes(communityId), voteNow());
  } catch (err) {
    console.error('[NowNext] join times not read:', err);
    return null;
  }
}

async function freshBallot(
  readMembers: () => Promise<string[]>,
  serverUrl: string,
  publicKey: string,
  issueId: string,
  withLabels: boolean,
  /** The community, in a members vote: its recent joiners are counted too. */
  recentIn: string | null = null,
): Promise<Fresh> {
  const [members, solutions] = await Promise.all([readMembers(), readSolutions(serverUrl, publicKey, issueId)]);
  if (!solutions) throw new Error('The solutions could not be read');
  const ballot = ruleBallot({ solutions: solutions.solutions, backings: solutions.backings, members }, voteRules());
  let labels: Record<string, string> = {};
  if (withLabels) {
    const texts = await readSolutionTexts(serverUrl, publicKey, solutions.contractId);
    labels = Object.fromEntries(Object.entries(texts).map(([id, text]) => [id, shortWords(text)]));
  }
  return { ballot, labels, members, recent: recentIn ? await recentJoiners(recentIn, members) : null };
}

function Body({ issueId, communityId, onDone, onClose, onStarted, secretChoice, secretReady, state }: Omit<StartVoteSheetFullProps, 'open'>) {
  const { t, tn } = useI18n();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const { format, input, short } = state;
  const rules = useMemo(() => voteRules(), []);
  const fixed = rules.close === 'fixed';
  const offered = secretVoteOffered();
  const demo = isDemoDataMode();

  const [openedAt] = useState(voteNow);
  // A short issue: when a vote started at `closeFrom` closes. Moved along at the press of the button.
  const [closeFrom, setCloseFrom] = useState(openedAt);
  const soonest = short ? voteCloseFor(short, closeFrom) : null;
  const onTime = !!short && soonest === short.voteUntil;
  const soonestLabel = soonest === null
    ? ''
    : onTime
      ? t('council.p.vote.planned', 'As planned, {date}', { date: format.time(soonest) })
      : t('council.p.vote.full', 'Full length, until {date}', { date: format.time(soonest) });
  const chips = useMemo<DateChip[]>(() => (soonest !== null ? [{ id: SOONEST, label: soonestLabel, iso: soonest }] : [
    { id: '3', label: t('pathway.nowNext.inDays3', 'In 3 days'), iso: inDaysAtHour(openedAt, 3) },
    { id: '5', label: t('pathway.nowNext.inDays5', 'In 5 days'), iso: inDaysAtHour(openedAt, 5) },
    { id: '7', label: t('pathway.nowNext.inDays7', 'In 7 days'), iso: inDaysAtHour(openedAt, 7) },
  ]), [openedAt, t, soonest, soonestLabel]);
  const [pick, setPick] = useState<DatePick>(() => (short ? { kind: 'chip', id: SOONEST } : fixed ? { kind: 'chip', id: String(VOTE_DEFAULT_DAYS) } : { kind: 'none' }));
  const [mode, setMode] = useState<'open' | 'secret'>('open');
  const [fresh, setFresh] = useState<Fresh | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<MoveFailure | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const readMembers = useCallback(async (): Promise<string[]> => {
    if (!serverUrl || !publicKey) return [];
    const read = await dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId })).unwrap();
    return Array.isArray(read.members) ? read.members : [];
  }, [dispatch, serverUrl, publicKey, communityId]);

  // The rule a vote started now gets, as the box read it: the community's kind and the issue's age.
  const { voters } = state;
  const whoKnown = voters.status === 'ready';
  const membersVote = whoKnown && voters.who === 'members';
  const community = state.communityName || t('pathway.mandate.theCommunity', 'the community');
  const recentIn = membersVote ? communityId : null;

  // The ballot as it would be now, read when the sheet opens.
  const [readTurn, setReadTurn] = useState(0);
  useEffect(() => {
    if (!serverUrl || !publicKey) return undefined;
    let cancelled = false;
    freshBallot(readMembers, serverUrl, publicKey, issueId, true, recentIn).then(
      (f) => { if (!cancelled) { setFresh(f); setReadFailed(false); } },
      (err: unknown) => {
        console.error('[NowNext] ballot read failed:', err);
        if (!cancelled) setReadFailed(true);
      },
    );
    return () => { cancelled = true; };
  }, [readMembers, serverUrl, publicKey, issueId, recentIn, readTurn]);

  const effects = useMemo(
    () => (input && fresh
      ? moveEffects('startVote', input, { ballot: { on: fresh.ballot.ballot, off: fresh.ballot.leftOff }, labels: fresh.labels, unverified: state.unverified, mode }, format)
      : null),
    [input, fresh, state.unverified, mode, format],
  );

  const picked = pickedMoment(pick, chips, true);
  const moment = typeof picked === 'string' && soonest !== null ? fromSoonest(picked, soonest) : picked;
  const earliest = soonest !== null ? Date.parse(soonest) : openedAt + VOTE_MIN_HOURS * HOUR_MS;
  const tooSoon = typeof moment === 'string' && Date.parse(moment) < (fixed || short ? earliest : openedAt);
  const closeMissing = (fixed || !!short) && typeof moment !== 'string';
  const secretWaits = mode === 'secret' && secretReady === false;
  const label = msgText(t, tn, MOVING.label('startVote'));
  // A ballot this long can be voted on openly only.
  const tooManyForSecret = mode === 'secret' && (fresh?.ballot.ballot.length ?? 0) > MAX_SECRET_SOLUTIONS;
  const tooManyText = t('pathway.voteSetup.tooMany', 'A secret vote can have at most {n} solutions, and this one would have {m}.', { n: MAX_SECRET_SOLUTIONS, m: fresh?.ballot.ballot.length ?? 0 });
  // A closing time months away may be a slip, and it can only move later: it is asked about first.
  const farDays = typeof moment === 'string' && !tooSoon ? farCloseDays(moment, openedAt) : null;
  const [farFor, setFarFor] = useState<string | null>(null);
  const farUnsure = farDays !== null && farFor !== moment;

  const tooSoonText = (soonestNow: string): string =>
    t('council.p.vote.tooSoon', 'Pick a time no earlier than {date}.', { date: format.time(soonestNow) });
  const refusalText = (why: MakeVotePlanRefusal): string => {
    switch (why) {
      case 'emptyBallot':
        return msgText(t, tn, MOVING.refuseEmptyBallot());
      case 'noClose':
        return t('pathway.nowNext.closeMissing', 'Choose when voting closes.');
      default:
        if (soonest !== null) return tooSoonText(soonest);
        return fixed
          ? t('pathway.nowNext.closeTooSoon', 'Pick a time at least 24 hours from now.')
          : t('pathway.nowNext.closeInPast', 'Pick a time after now.');
    }
  };

  // The plan written for this try, to tell our own move from another mover's after an unsure answer.
  const pending = useRef<{ first: Fresh; plan: VotePlan; before: string | null } | null>(null);
  const [otherSaid, setOtherSaid] = useState(false);
  // Also when the page hears of it while this sheet is open, unless it is this try's own move that it hears of.
  const otherMoved = otherSaid || (!busy && !failure && isLater(state.snapshot.liveStage, 'proposals'));

  /**
   * Steps 4 and 5, once the issue is at the Vote by this mover's hand. `held` lets go of the
   * issue's reads held since the plan was written; without it they are held from here.
   */
  const finish = async (first: Fresh, made: VotePlan, held?: () => void) => {
    if (!serverUrl || !publicKey) return;
    const release = held ?? holdContract(issueId);
    dispatch(setInitiativeStage({ initiativeId: issueId, stage: 'vote' }));
    let plan = made;
    let logSaved = true;
    try {
      try {
        // Someone who started at the same moment may have written their plan over this one.
        await settleStart(serverUrl, publicKey, issueId, made, null, true);
      } catch (err) {
        console.error('[NowNext] plan check after the move failed:', err);
      }
      try {
        const second = await freshBallot(() => Promise.resolve(first.members), serverUrl, publicKey, issueId, false);
        if (!sameBallot(first.ballot, second.ballot)) {
          plan = await saveBallotOnce(serverUrl, publicKey, issueId, second.ballot, new Date(voteNow()).toISOString());
        }
      } catch (err) {
        // Every app checks the left-off solutions again (checkPlan) and flags one that met the rule.
        console.error('[NowNext] ballot check after the move failed:', err);
      }
      try {
        await appendStageLog(serverUrl, publicKey, issueId, { stage: 'vote', at: new Date(voteNow()).toISOString(), by: publicKey });
      } catch (err) {
        console.error('[NowNext] stage log append failed:', err);
        logSaved = false;
      }
    } finally {
      release();
    }
    pending.current = null;
    await state.snapshot.settle('vote');
    state.snapshot.show();
    onStarted?.({ plan, logSaved });
    onDone();
  };

  /** The issue is at a later step by someone else's hand: nothing more to do here. */
  const sayOtherMoved = async (stage: Parameters<typeof format.stage>[0]) => {
    clearOwnMove(issueId);
    pending.current = null;
    setFailure(null);
    setOtherSaid(true);
    await state.snapshot.refresh();
    pageStatus.say(t('pathway.nowNext.otherMoved', 'Someone else already moved it to {stage}.', { stage: format.stage(stage) }));
  };

  const start = async () => {
    if (!serverUrl || !publicKey || !input || !whoKnown || busy) return;
    setBusy(true);
    setFailure(null);
    setRefused(null);
    try {
      // One tab of this browser at a time: a second one would write its plan over the first one's.
      await withVoteLock(issueId, startNow);
    } catch (err) {
      if (!(err instanceof SetUpStopped)) throw err;
      setRefused(t('pathway.voteSetup.startingElsewhere', 'This vote is being started in another tab of this browser. Finish it there, or close that tab and try again.'));
    } finally {
      setBusy(false);
    }
  };

  const startNow = async () => {
    if (!serverUrl || !publicKey) return;
    // From the plan to the log, the issue's reads wait on this page: it reads once, after them.
    let release: (() => void) | null = null;
    try {
      // 1. The ballot, members read fresh.
      let first: Fresh;
      try {
        first = await freshBallot(readMembers, serverUrl, publicKey, issueId, false, recentIn);
        // A members vote is held among the people on this list: an empty one is a read that failed.
        if (membersVote && first.members.length === 0) throw new Error('The members could not be read');
      } catch (err) {
        const why = moveFailure(err, t);
        setFailure({ text: why.unsure ? t('pathway.nowNext.ballotUnread', 'We could not read the solutions just now. Nothing was changed. Try again.') : why.text, unsure: false });
        return;
      }
      if (mode === 'secret' && first.ballot.ballot.length > MAX_SECRET_SOLUTIONS) {
        setFresh({ ...first, labels: fresh?.labels ?? {} });
        return;
      }
      const startsAt = voteNow();
      let closesAt = typeof moment === 'string' ? moment : null;
      if (short) {
        // The time as it is now, not as it was when the sheet opened: what was chosen may have become too soon.
        const now = voteCloseFor(short, startsAt);
        const planned = pick.kind === 'chip';
        if (closesAt !== null && !planned) closesAt = fromSoonest(closesAt, now);
        if (planned ? now !== soonest : closesAt === null || Date.parse(closesAt) < Date.parse(now)) {
          setCloseFrom(startsAt);
          setRefused(planned ? tooSoonText(now) : null);
          return;
        }
      }
      const made = makeVotePlan({
        mode, rules, closesAt, setAt: new Date(startsAt).toISOString(), setBy: publicKey, ballot: first.ballot,
        ...(membersVote ? { who: 'members' as const, listed: first.members.length, ...(first.recent !== null ? { recent: first.recent } : {}) } : {}),
        ...(!membersVote && state.canVoteIds ? { couldVote: state.canVoteIds.length } : {}),
      });
      if (!made.ok) {
        setRefused(refusalText(made.why));
        return;
      }
      // 2. The plan, silently; a plan left by a failed move is rewritten on the next try.
      release = holdContract(issueId);
      let before: string | null;
      try {
        before = await saveVotePlan(serverUrl, publicKey, issueId, made.plan);
      } catch (err) {
        if (err instanceof PlanRefused && err.why !== 'unreadable') {
          // At the Vote already: by an earlier try of this sheet whose answer was lost, or by someone else.
          release();
          release = null;
          await whoseStart();
          return;
        }
        const why = moveFailure(err, t);
        setFailure({ text: why.unsure ? t('pathway.nowNext.planUnsaved', 'The vote could not be set up just now. Nothing was moved. Try again.') : why.text, unsure: false });
        return;
      }
      pending.current = { first, plan: made.plan, before };
      // 3. The move (passkey).
      try {
        markOwnMove(issueId, 'vote');
        await moveIssue(serverUrl, publicKey, issueId, 'vote');
      } catch (err) {
        clearOwnMove(issueId);
        // Someone else's start may be what stopped this one: their plan is put back then.
        const whose = await settleStart(serverUrl, publicKey, issueId, made.plan, before, false).catch(() => 'none' as const);
        if (whose === 'other') await sayOtherMoved('vote');
        else setFailure(moveFailure(err, t));
        return;
      }
      // 4 and 5.
      await finish(first, made.plan, release);
    } finally {
      release?.();
    }
  };

  // "Check again" after an unsure answer: at the Vote with this try's plan, the start went through.
  const whoseStart = async () => {
    if (!serverUrl || !publicKey) return;
    try {
      const mine = pending.current;
      if (mine && (await settleStart(serverUrl, publicKey, issueId, mine.plan, mine.before, false)) === 'mine') {
        setFailure(null);
        await finish(mine.first, mine.plan);
        return;
      }
      const now = await readIssuePlans(serverUrl, publicKey, issueId);
      if (now.stage && now.stage !== 'proposals') {
        await sayOtherMoved(now.stage);
        return;
      }
      setFailure(null);
      setReadTurn((n) => n + 1);
    } catch (err) {
      setFailure(moveFailure(err, t));
    }
  };
  const checkAgain = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await whoseStart();
    } finally {
      setBusy(false);
    }
  };

  const refusal = effects?.refusal ? msgText(t, tn, effects.refusal) : null;
  const ready = !otherMoved && whoKnown && !!effects && !refusal && !closeMissing && !tooSoon && !secretWaits && !tooManyForSecret && !farUnsure;
  const preview = typeof moment === 'string' && !tooSoon
    ? msgText(t, tn, fixed ? BOX.voteCloses(format.time(moment)) : BOX.votePlannedClose(format.time(moment)))
    : null;
  const secretWhyNot = demo
    ? t('pathway.nowNext.secretDemo', 'Secret votes are not part of the demo.')
    : t('pathway.nowNext.secretNoBoxes', 'This app has no ballot boxes, so a vote here cannot be secret.');

  const footer = (
    <div className={styles.buttons}>
      <Button type="button" variant="primary" size="lg" loading={busy} disabled={!ready} onClick={() => void inTap(start)}>
        {label}
      </Button>
      <Button type="button" variant="secondary" size="lg" disabled={busy} onClick={onClose}>
        {t('common.cancel', 'Cancel')}
      </Button>
    </div>
  );

  let content: ReactNode;
  if (otherMoved) {
    content = (
      <p className={styles.sheetNoteInk}>
        {t('pathway.nowNext.otherMoved', 'Someone else already moved it to {stage}.', { stage: format.stage(state.snapshot.liveStage) })}
      </p>
    );
  } else if (voters.status === 'unknown') {
    content = (
      <div className={styles.statusBlock}>
        <p className={styles.errorNote}>{msgText(t, tn, VOTERS.startUnread(community))}</p>
        <button type="button" className={styles.textButton} onClick={() => void voters.retry()}>
          {t('pathway.nowNext.tryAgain', 'Try again')}
        </button>
      </div>
    );
  } else if (readFailed && !fresh) {
    content = (
      <div className={styles.statusBlock}>
        <p className={styles.errorNote}>{t('pathway.nowNext.ballotUnread', 'We could not read the solutions just now. Nothing was changed. Try again.')}</p>
        <button type="button" className={styles.textButton} onClick={() => setReadTurn((n) => n + 1)}>
          {t('pathway.nowNext.tryAgain', 'Try again')}
        </button>
      </div>
    );
  } else if (!effects || !whoKnown) {
    content = <p className={styles.sheetNote} aria-busy="true">{t('pathway.nowNext.readingBallot', 'Reading the solutions…')}</p>;
  } else if (refusal) {
    content = <p className={styles.sheetNoteInk}>{refusal}</p>;
  } else {
    content = (
      <>
        {effects.warnings.map((w) => <p key={w.key} className={styles.warningNote}>{msgText(t, tn, w)}</p>)}
        {membersVote && fresh && VOTERS.startLines(fresh.members.length, fresh.recent, community).map((m) => (
          <p key={m.key} className={styles.does}>{msgText(t, tn, m)}</p>
        ))}
        {effects.does.map((d) => <p key={d.key} className={styles.does}>{msgText(t, tn, d)}</p>)}
        <DateChips
          legend={fixed ? t('pathway.nowNext.votingCloses', 'Voting closes') : t('pathway.nowNext.plannedClose', 'Planned close (optional)')}
          chips={chips}
          value={pick}
          onChange={(v) => { setPick(v); setRefused(null); }}
          pickLabel={t('pathway.nowNext.pickDateTime', 'Pick a date and time')}
          fieldLabel={t('pathway.nowNext.dateTimeField', 'Date and time, in your time zone')}
          withTime
          noneLabel={fixed || short ? undefined : t('pathway.nowNext.noDate', 'No date')}
          min={new Date(fixed || short ? earliest : openedAt).toISOString()}
          // A short issue's first choice names its date itself.
          preview={short && pick.kind === 'chip' ? null : preview}
          help={short && !onTime ? t('council.p.vote.lateWhy', 'The vote starts later than planned, so it keeps its full length.') : undefined}
          error={tooSoon ? (soonest !== null ? tooSoonText(soonest) : fixed ? t('pathway.nowNext.closeTooSoon', 'Pick a time at least 24 hours from now.') : t('pathway.nowNext.closeInPast', 'Pick a time after now.')) : null}
          disabled={busy}
        />
        {farDays !== null && typeof moment === 'string' && (
          <FarCloseCheck days={farDays} date={format.time(moment)} checked={farFor === moment} onChange={(on) => setFarFor(on ? moment : null)} disabled={busy} />
        )}
        <fieldset className={styles.section} disabled={busy}>
          <legend className={styles.sectionHeading}>{t('pathway.nowNext.whoSees', 'Who can see the votes')}</legend>
          <label className={styles.option}>
            <input type="radio" name={`${issueId}-mode`} checked={mode === 'open'} onChange={() => setMode('open')} />
            <span className={styles.optionText}>
              {t('pathway.nowNext.notSecret', 'Not secret: everyone who can read this issue sees who gave hearts to what.')}
            </span>
          </label>
          <label className={styles.option}>
            <input type="radio" name={`${issueId}-mode`} checked={mode === 'secret'} disabled={!offered} onChange={() => setMode('secret')} />
            <span className={styles.optionText}>
              {t('pathway.nowNext.secret', 'Secret: no name is attached to a ballot.')}
            </span>
          </label>
          {!offered && <p className={styles.sheetNote}>{secretWhyNot}</p>}
          {tooManyForSecret && <p className={styles.errorNote} role="alert">{tooManyText}</p>}
          {mode === 'secret' && secretChoice}
        </fieldset>
        <p className={styles.warningNote}>{msgText(t, tn, MOVING.noReturn())}</p>
      </>
    );
  }

  return (
    <Modal
      isOpen
      onClose={busy ? () => {} : onClose}
      title={msgText(t, tn, MOVING.title(label))}
      fullScreen
      footer={footer}
      cancelLabel={t('common.cancel', 'Cancel')}
      closeLabel={t('common.close', 'Close')}
    >
      <div className={styles.sheet}>
        {content}
        {refused && <p className={styles.errorNote} role="alert">{refused}</p>}
        {failure && (
          <div className={styles.statusBlock}>
            <p className={styles.errorNote} role="alert">{failure.text}</p>
            {failure.unsure && (
              <button type="button" className={styles.textButton} onClick={() => void checkAgain()}>
                {t('pathway.nowNext.checkAgain', 'Check again')}
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Shown only while open, so each opening reads the ballot and the time afresh. */
export default function StartVoteSheet({ open, ...rest }: StartVoteSheetFullProps) {
  return open ? <Body {...rest} /> : null;
}
