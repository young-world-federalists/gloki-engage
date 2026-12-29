import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useAppSelector } from '../../../../store/hooks';
import { useI18n } from '../../../../i18n';
import { Banner, Button, WaitSteps } from '../../../shared';
import { useVoters } from '../../../../hooks/useVoters';
import { getInitiativeRoles, isAuthorOrCoAuthor } from '../../../../services/initiativeRoles';
import { startSecretVote } from '../../../../services/secretVote';
import { MIN_VOTERS, papersFor, readPapers, type SetupStep } from '../../../../services/contracts/secretBallot';
import { NO_BALLOT_PAPERS } from '../../../../services/contracts/glokiEngageCommunity';
import { PlanRefused, makeVoteOpen, saveOpenVote, saveSecretClose } from '../../../../services/contracts/issuePlan';
import { MAX_SECRET_SOLUTIONS, MIN_OPEN_SECONDS, SetUpStopped, closeFits, keepMadeBallot, madeBallot } from '../../../../services/contracts/ballotSetup';
import { heldElsewhere, runSetUp, setUpRun, watchSetUpRuns, withVoteLock } from '../../../../services/setupRuns';
import { VOTE_MIN_HOURS } from '../../../../services/pathway/decisions';
import { farCloseDays } from '../../../../services/pathway/farClose';
import { closingTime } from '../../../../services/pathway/plan';
import { voteNow } from '../../../../services/pathway/voteClock';
import { VOTERS, msgText, pathwayFormat } from '../../../../services/pathway/progressMessages';
import type { VotePlan } from '../../../../types/pathway';
import MakeOpenVote from './MakeOpenVote';
import FarCloseCheck from '../../../initiative/FarCloseCheck';
import { setupStoppedText } from './setupStoppedText';
import styles from './SecretVote.module.scss';

interface SecretVoteOrganizerProps {
  initiativeId: string;
  communityId: string;
  /** Whether a secret vote can still be set up: the issue has none, and nobody has voted in the open. */
  canSetUp: boolean;
  /** The solutions on the ballot, by id, in ballot order. */
  solutionIds: string[];
  /** Each voter's credits, as the open vote would give them. */
  credits: number;
  onChanged: () => Promise<void> | void;
  /**
   * A vote started as secret (`vote_plan`, PLAN.md W1-E): its authors finish the set-up here, with
   * the plan's ballot and closing time. Absent or null: the old offer, for an issue with no plan.
   */
  plan?: VotePlan | null;
  /** Open ballots already on the issue. With a plan, any at all means the vote can only be open now. */
  openBallots?: number;
}

const DAY_MS = 24 * 3600 * 1000;
/** The set-up's steps, in the order they happen (secretBallot.ts, secretVote.ts). */
const SETUP_STEPS: SetupStep[] = ['creating', 'admitting', 'boxes', 'opening', 'linking'];

// A set-up under way on this device, by issue: set when it starts, taken away when it ends either way. One
// still there when the card opens again was cut off (the page closed or reloaded, the phone dropped it).
const startedName = (initiativeId: string) => `gloki.secretSetup.${initiativeId}`;
const noteStarted = (initiativeId: string, on: boolean): void => {
  try {
    if (on) localStorage.setItem(startedName(initiativeId), String(Date.now()));
    else localStorage.removeItem(startedName(initiativeId));
  } catch { /* storage off: the note is only a help */ }
};
const wasCutOff = (initiativeId: string): boolean => {
  try { return localStorage.getItem(startedName(initiativeId)) !== null; } catch { return false; }
};
/** How often the card looks whether another tab is at work, and moves its clock on. */
const LOOK_MS = 5000;

/** A local date and time in the form an `<input type="datetime-local">` takes. */
const localInput = (date: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * What an issue's authors see before its vote is secret: the card that sets
 * a secret vote up, as long as nobody has voted. Renders nothing for anyone
 * else, and nothing once the vote is set up: its voter list is fixed then.
 */
const SecretVoteOrganizer: React.FC<SecretVoteOrganizerProps> = ({ initiativeId, communityId, canSetUp, solutionIds, credits, onChanged, plan = null, openBallots = 0 }) => {
  const { t, tn, locale } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const communityName = useAppSelector((s) => String(s.communities.communityProperties[communityId]?.name ?? ''));
  const { ids, who, status: votersStatus, retry: retryVoters } = useVoters(initiativeId, communityId);
  const [isAuthor, setIsAuthor] = useState(false);
  // A vote planned as secret needs its set-up: the card is open from the start.
  const [open, setOpen] = useState(!!plan);
  // Moves on while the card is open: "at least 10 minutes" counts from now, not from when it appeared.
  const [now, setNow] = useState(voteNow);
  // A planned vote starts from its plan's closing time, if that still leaves time to vote. Until the
  // ballot is set up the author may choose another: nobody can vote before, and the plan is rewritten.
  const [closes, setCloses] = useState(() => {
    const planned = plan ? closingTime(plan) : null;
    const at = planned ? Date.parse(planned) : (madeBallot(initiativeId)?.closesAt ?? Number.NaN) * 1000;
    return localInput(new Date(Number.isFinite(at) && at > voteNow() + MIN_OPEN_SECONDS * 1000 ? at : voteNow() + 7 * DAY_MS));
  });
  // The set-up runs on when this card leaves the screen, and its steps are here again when the card is.
  const { step, error } = useSyncExternalStore(watchSetUpRuns, () => setUpRun(initiativeId));
  // Another tab at work on this vote; null until looked.
  const [elsewhere, setElsewhere] = useState<boolean | null>(null);
  const [farFor, setFarFor] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    const look = () => void heldElsewhere(initiativeId).then((is) => {
      if (cancelled) return;
      setElsewhere(is);
      setNow(voteNow());
    });
    look();
    const timer = window.setInterval(look, LOOK_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [initiativeId]);
  // How many of the members who may vote have a ballot paper: they make the voter list. Null until read.
  const [withPaper, setWithPaper] = useState<number | null>(null);
  const [noPapers, setNoPapers] = useState(false);
  const [papersFailed, setPapersFailed] = useState(false);
  const [papersAsked, setPapersAsked] = useState(0);
  // Planned set-up only: someone voted openly before the secret vote was ready (an app from before plans).
  const votedFirst = error instanceof SetUpStopped && error.why === 'votedFirst';
  const [openFailed, setOpenFailed] = useState(false);
  const [openAsked, setOpenAsked] = useState(0);
  const makingOpen = useRef(-1);

  useEffect(() => {
    if (!serverUrl || !publicKey) return;
    let cancelled = false;
    getInitiativeRoles(serverUrl, publicKey, initiativeId).then(
      (roles) => { if (!cancelled) setIsAuthor(isAuthorOrCoAuthor(roles, publicKey)); },
      (err: unknown) => console.error('Failed to read the issue\'s authors:', err),
    );
    return () => { cancelled = true; };
  }, [serverUrl, publicKey, initiativeId]);

  // Who may vote, by the vote's own rule (hooks/useVoters.ts). Known only once every answer is in: a list
  // written while answers were missing would leave people out for good.
  const settled = ids !== null;
  const voters = useMemo(() => ids ?? [], [ids]);
  const membersVote = who === 'members';

  // Counted when the card is opened, from the author's own copy of the community.
  useEffect(() => {
    if (!open || !isAuthor || !settled) return undefined;
    let cancelled = false;
    readPapers(communityId, true).then(
      (papers) => {
        if (cancelled) return;
        setPapersFailed(false);
        setWithPaper(papersFor(papers, voters).length);
      },
      (err: unknown) => {
        console.error('Failed to read the ballot papers:', err);
        if (cancelled) return;
        // Only a community from before ballot papers has none; a reading that failed says nothing, and is asked again.
        if (err instanceof Error && err.name === NO_BALLOT_PAPERS) setNoPapers(true);
        else setPapersFailed(true);
      },
    );
    return () => { cancelled = true; };
  }, [open, isAuthor, settled, communityId, voters, papersAsked]);

  // A planned secret vote that someone voted on openly can only be open now: the plan's mode is
  // rewritten to open (issuePlan.ts), once per try, by an author's app. Their ballot is not set aside.
  const gap = !!plan && (openBallots > 0 || votedFirst);
  useEffect(() => {
    if (!gap || !isAuthor || !serverUrl || !publicKey || makingOpen.current === openAsked) return undefined;
    makingOpen.current = openAsked;
    let cancelled = false;
    (async () => {
      try {
        await withVoteLock(initiativeId, () => saveOpenVote(serverUrl, publicKey, initiativeId));
        if (!cancelled) await onChanged();
      } catch (err) {
        // The secret ballot is there after all: the ballots seen were its own. The page reads it again.
        if (err instanceof PlanRefused && err.why === 'alreadySetUp') { if (!cancelled) await onChanged(); return; }
        console.error('Failed to make the vote open:', err);
        if (!cancelled) setOpenFailed(true);
      }
    })();
    return () => { cancelled = true; };
    // onChanged is the caller's refresh: a new function each render, not a reason to write again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gap, isAuthor, serverUrl, publicKey, initiativeId, openAsked]);

  if (!isAuthor || !serverUrl || !publicKey) return null;

  if (gap) {
    return (
      <Banner tone="warning">
        {t('pathway.voteSetup.openedFirst', 'Someone voted openly before the secret vote was ready, so this vote can only be open now.')}
        {openFailed && (
          <div className={styles.below}>
            <p className={styles.refused}>{t('pathway.voteSetup.makeOpenFailed', 'The vote could not be changed to an open vote just now.')}</p>
            <Button size="sm" variant="secondary" onClick={() => { setOpenFailed(false); setOpenAsked((n) => n + 1); }}>{t('common.retry', 'Try again')}</Button>
          </div>
        )}
      </Banner>
    );
  }

  if (!plan && !canSetUp) return null;

  // The time in the field. When it is still the plan's own (to the minute), the plan's exact second.
  const plannedClose = plan ? closingTime(plan) : null;
  const plannedSeconds = plannedClose ? Math.floor(Date.parse(plannedClose) / 1000) : Number.NaN;
  const chosenSeconds = Math.floor(new Date(closes).getTime() / 1000);
  const keepsPlan = Number.isFinite(plannedSeconds) && Math.floor(plannedSeconds / 60) === Math.floor(chosenSeconds / 60);
  const closesAt = keepsPlan ? plannedSeconds : chosenSeconds;
  const labels = plan ? plan.ballot : solutionIds;
  const enough = withPaper !== null && withPaper >= MIN_VOTERS;
  const timeFits = closeFits(closesAt, now);
  const closesIso = Number.isFinite(closesAt) ? new Date(closesAt * 1000).toISOString() : null;
  const closesText = closesIso ? pathwayFormat(locale).time(closesIso) : '';
  const farDays = farCloseDays(closesIso, now);
  const tooMany = labels.length > MAX_SECRET_SOLUTIONS;
  const valid = settled && timeFits && enough && labels.length > 0 && !tooMany && (farDays === null || farFor === closesAt);
  const busy = step !== null || elsewhere === true;
  // What a set-up that was cut off, or stopped at a ballot box, had already made.
  const made = step === null && madeBallot(initiativeId) !== null;
  const cutOff = !busy && elsewhere !== null && !error && wasCutOff(initiativeId);
  const without = withPaper === null ? 0 : voters.length - withPaper;

  const stepText: Record<SetupStep, string> = {
    creating: t('mechanisms.secret.stepCreating', 'Creating the ballot on your node…'),
    admitting: t('mechanisms.secret.stepAdmitting', 'Writing the voter list…'),
    opening: t('mechanisms.secret.stepOpening', 'Opening the vote…'),
    boxes: t('mechanisms.secret.stepBoxes', 'Asking the ballot boxes to carry it…'),
    linking: t('mechanisms.secret.stepLinking', 'Linking it to this issue…'),
  };

  const setUp = async () => {
    // The card may have stood open for hours.
    setNow(voteNow());
    if (!closeFits(closesAt, voteNow())) return;
    noteStarted(initiativeId, true);
    await runSetUp(initiativeId, async (onStep) => {
      // A new closing time goes on the plan first, so the issue and its ballot say the same time.
      if (plan && !keepsPlan) {
        try {
          await saveSecretClose(serverUrl, publicKey, initiativeId, new Date(closesAt * 1000).toISOString());
        } catch (err) {
          if (err instanceof PlanRefused && err.why === 'alreadySetUp') throw new SetUpStopped('alreadySetUp', err.message);
          if (err instanceof PlanRefused && err.why === 'notSecret') throw new SetUpStopped('nowOpen', err.message);
          throw err;
        }
      }
      await startSecretVote(serverUrl, publicKey, { initiativeId, communityId, voters, labels, credits, closesAt, onStep });
    });
    noteStarted(initiativeId, false);
    const { error: why } = setUpRun(initiativeId);
    if (why) console.error('Failed to set up the secret vote:', why);
    // Done, or overtaken by someone else: either way the page reads the issue again.
    if (!why || (why instanceof SetUpStopped && ['alreadySetUp', 'nowOpen', 'changed', 'votedFirst'].includes(why.why))) await onChanged();
  };

  // The way out of a secret vote that cannot be set up: an author may hold it in the open instead.
  const makeOpen = async () => {
    if (!closesIso) return;
    try {
      await withVoteLock(initiativeId, () => makeVoteOpen(serverUrl, publicKey, initiativeId, closesIso));
    } catch (err) {
      // Set up, or made open, by someone else in the meantime: the page shows what the vote is now.
      if (!(err instanceof PlanRefused)) throw err;
    }
    keepMadeBallot(initiativeId, null);
    await onChanged();
  };

  if (!open) {
    return (
      <Banner tone="info" title={t('pathway.voteSetup.offerTitle', 'This vote is not secret: everyone can see who gave hearts to what')}>
        {t('mechanisms.secret.offerBody', 'As an author you can make it a secret ballot, as long as nobody has voted.')}
        <div className={styles.below}>
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{t('mechanisms.secret.offer', 'Make it secret')}</Button>
        </div>
      </Banner>
    );
  }

  return (
    <div className={styles.card}>
      <p className={styles.cardTitle}>
        {plan
          ? t('pathway.voteSetup.plannedTitle', 'Finish setting up the secret vote')
          : t('mechanisms.secret.setupTitle', 'Set up a secret vote')}
      </p>
      {plan && (
        <p className={styles.cardText}>
          {t('pathway.voteSetup.plannedBody', 'This vote was started as a secret vote. Members cannot vote until an author sets it up here.')}
        </p>
      )}
      <p className={styles.cardText}>
        {t('pathway.voteSetup.line1', 'No name is attached to a ballot. But if there are few voters, or they all make the same choice, the result can still show how people voted.')}
      </p>
      <p className={styles.cardText}>
        {t('pathway.voteSetup.line2', 'The voter list is made now, from the members counted below. Nobody can be added later.')}
      </p>
      <p className={styles.cardText}>
        {t('pathway.voteSetup.line3', 'Results show after the closing time. You cannot end the vote early, change the closing time or undo this.')}
      </p>
      <label className={styles.field}>
        <span className={styles.label}>{t('mechanisms.secret.closesLabel', 'Voting closes')}</span>
        <input
          className={styles.input}
          type="datetime-local"
          value={closes}
          min={localInput(new Date(now + MIN_OPEN_SECONDS * 1000))}
          onChange={(e) => setCloses(e.target.value)}
          disabled={busy}
        />
      </label>
      {plan && (
        <p className={styles.small}>{t('pathway.voteSetup.closeUntilSetUp', 'You can change the closing time until the vote is set up.')}</p>
      )}
      {Number.isFinite(closesAt) && !timeFits && (
        <p className={styles.refused}>
          {t('mechanisms.secret.timesRefused', 'Leave at least 10 minutes for voting.')}
        </p>
      )}
      {farDays !== null && (
        <FarCloseCheck days={farDays} date={closesText} checked={farFor === closesAt} onChange={(on) => setFarFor(on ? closesAt : null)} disabled={busy} />
      )}
      {tooMany && (
        <p className={styles.refused}>
          {t('pathway.voteSetup.tooMany', 'A secret vote can have at most {n} solutions, and this one would have {m}.', { n: MAX_SECRET_SOLUTIONS, m: labels.length })}
        </p>
      )}
      {/* Without the list of who may vote the button stays off: said, with a way to ask again. */}
      {!settled && (votersStatus === 'unknown' ? (
        <p className={styles.refused}>
          {t('pathway.voteSetup.votersUnread', 'We could not read who may vote, so the vote cannot be set up yet.')}{' '}
          <Button size="sm" variant="secondary" onClick={() => void retryVoters()}>{t('common.retry', 'Try again')}</Button>
        </p>
      ) : (
        <p className={styles.small} role="status">{t('pathway.voteSetup.counting', 'Counting who would be on the voter list…')}</p>
      ))}
      {withPaper !== null && Array.isArray(members) && (
        <p className={styles.cardText}>
          {tn('pathway.voteSetup.roll', withPaper, {
            one: '1 of the {m} members will be on the voter list.',
            other: '{r} of the {m} members will be on the voter list.',
          }, { r: withPaper, m: membersVote ? voters.length : members.length })}
        </p>
      )}
      {withPaper !== null && !membersVote && Array.isArray(members) && members.length > voters.length && (
        <p className={styles.small}>
          {tn('pathway.voteSetup.unverified', members.length - voters.length, {
            one: '1 member is not verified yet, so cannot be on it.',
            other: '{u} members are not verified yet, so cannot be on it.',
          }, { u: members.length - voters.length })}
        </p>
      )}
      {without > 0 && membersVote && (
        <p className={styles.small}>
          {msgText(t, tn, VOTERS.noPaper(without, voters.length, communityName || t('pathway.mandate.theCommunity', 'the community')))}
        </p>
      )}
      {without > 0 && !membersVote && (
        <p className={styles.small}>
          {tn('pathway.voteSetup.noPaper', without, {
            one: '1 other member cannot be on it: they have not opened the community since secret votes began.',
            other: '{p} other members cannot be on it: they have not opened the community since secret votes began.',
          }, { p: without })}
        </p>
      )}
      {papersFailed && (
        <p className={styles.refused}>
          {t('mechanisms.secret.papersFailed', 'The ballot papers of this community could not be read.')}{' '}
          <Button size="sm" variant="secondary" onClick={() => { setPapersFailed(false); setPapersAsked((n) => n + 1); }}>{t('common.retry', 'Try again')}</Button>
        </p>
      )}
      {noPapers && (
        <p className={styles.refused}>
          {t('mechanisms.secret.noPapers', 'This community has no ballot papers: it was created before secret votes. A secret vote needs a community created since.')}
        </p>
      )}
      {withPaper !== null && !enough && (
        <p className={styles.refused}>
          {t('mechanisms.secret.tooFew', 'A secret vote needs at least {n} members who can vote and have a ballot paper.', { n: MIN_VOTERS })}
        </p>
      )}
      {elsewhere && !step && (
        <Banner tone="info">
          {t('pathway.voteSetup.elsewhere', 'A set-up of this vote is running in another tab of this browser. Let it finish there. If that page is stuck, close it and you can go on here.')}
        </Banner>
      )}
      {cutOff && (
        <Banner tone="info">
          {made
            ? t('pathway.voteSetup.cutOffMade', 'The last set-up on this device did not finish, probably because the page was closed or the phone went to sleep. What it made is kept on this device: press the button to go on from there. If the voter list has changed since, a new ballot is made.')
            : t('pathway.voteSetup.cutOff', 'The last set-up on this device did not finish, probably because the page was closed or the phone went to sleep. Set it up again.')}
        </Banner>
      )}
      {step && (
        <WaitSteps
          steps={SETUP_STEPS.map((s) => stepText[s])}
          at={SETUP_STEPS.indexOf(step)}
          note={t('pathway.voteSetup.waitNote', 'Keep this page open and your phone awake until every step is done. It can take a few minutes.')}
        />
      )}
      {!!error && !step && <Banner tone="error">{setupStoppedText(error, t, tn, publicKey)}</Banner>}
      <Button fullWidth loading={step !== null} disabled={!valid || busy} onClick={() => void setUp()}>
        {made ? t('pathway.voteSetup.goOn', 'Go on with the set-up') : t('mechanisms.secret.setup', 'Set up the secret vote')}
      </Button>
      {plan && !busy && (
        <MakeOpenVote
          date={closesText}
          fits={closeFits(closesAt, now, VOTE_MIN_HOURS * 3600)}
          sure={farDays === null || farFor === closesAt}
          onConfirm={makeOpen}
        />
      )}
      {!plan && (
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={busy}>
          {t('common.cancel', 'Cancel')}
        </Button>
      )}
    </div>
  );
};

export default SecretVoteOrganizer;
