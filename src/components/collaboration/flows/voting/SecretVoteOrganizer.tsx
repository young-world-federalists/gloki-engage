import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useAppSelector } from '../../../../store/hooks';
import { useT, useTn } from '../../../../i18n';
import { Banner, Button, WaitSteps } from '../../../shared';
import { useVoters } from '../../../../hooks/useVoters';
import { getInitiativeRoles, isAuthorOrCoAuthor } from '../../../../services/initiativeRoles';
import { startSecretVote } from '../../../../services/secretVote';
import { MIN_VOTERS, papersFor, readPapers, type SetupStep } from '../../../../services/contracts/secretBallot';
import { NO_BALLOT_PAPERS } from '../../../../services/contracts/glokiEngageCommunity';
import { saveOpenVote, saveSecretClose } from '../../../../services/contracts/issuePlan';
import { closingTime } from '../../../../services/pathway/plan';
import { VOTERS, msgText } from '../../../../services/pathway/progressMessages';
import type { VotePlan } from '../../../../types/pathway';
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
const SETUP_STEPS: SetupStep[] = ['creating', 'admitting', 'opening', 'boxes', 'linking'];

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
/** The shortest vote the card offers. */
const MIN_OPEN_SECONDS = 600;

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
  const t = useT();
  const tn = useTn();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const communityName = useAppSelector((s) => String(s.communities.communityProperties[communityId]?.name ?? ''));
  const { ids, who } = useVoters(initiativeId, communityId);
  const [isAuthor, setIsAuthor] = useState(false);
  // A vote planned as secret needs its set-up: the card is open from the start.
  const [open, setOpen] = useState(!!plan);
  const [shownAt] = useState(() => Date.now());
  // A planned vote starts from its plan's closing time, if that still leaves time to vote. Until the
  // ballot is set up the author may choose another: nobody can vote before, and the plan is rewritten.
  const [closes, setCloses] = useState(() => {
    const planned = plan ? closingTime(plan) : null;
    const at = planned ? Date.parse(planned) : Number.NaN;
    return localInput(new Date(Number.isFinite(at) && at > Date.now() + MIN_OPEN_SECONDS * 1000 ? at : Date.now() + 7 * DAY_MS));
  });
  const [step, setStep] = useState<SetupStep | null>(null);
  const [failed, setFailed] = useState('');
  const [cutOff, setCutOff] = useState(() => wasCutOff(initiativeId));
  // How many of the members who may vote have a ballot paper: they make the voter list. Null until read.
  const [withPaper, setWithPaper] = useState<number | null>(null);
  const [noPapers, setNoPapers] = useState(false);
  const [papersFailed, setPapersFailed] = useState(false);
  const [papersAsked, setPapersAsked] = useState(0);
  // Planned set-up only: someone voted openly before the secret vote was ready (an app from before plans).
  const [votedFirst, setVotedFirst] = useState(false);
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
        await saveOpenVote(serverUrl, publicKey, initiativeId);
        if (!cancelled) await onChanged();
      } catch (err) {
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
  const timeFits = Number.isFinite(closesAt) && closesAt > shownAt / 1000 + MIN_OPEN_SECONDS;
  const valid = settled && timeFits && enough && labels.length > 0;
  const without = withPaper === null ? 0 : voters.length - withPaper;

  const stepText: Record<SetupStep, string> = {
    creating: t('mechanisms.secret.stepCreating', 'Creating the ballot on your node…'),
    admitting: t('mechanisms.secret.stepAdmitting', 'Writing the voter list…'),
    opening: t('mechanisms.secret.stepOpening', 'Opening the vote…'),
    boxes: t('mechanisms.secret.stepBoxes', 'Asking the ballot boxes to carry it…'),
    linking: t('mechanisms.secret.stepLinking', 'Linking it to this issue…'),
  };

  const setUp = async () => {
    setFailed('');
    setCutOff(false);
    setStep('creating');
    noteStarted(initiativeId, true);
    // A new closing time goes on the plan first, so the issue and its ballot say the same time.
    if (plan && !keepsPlan) {
      try {
        await saveSecretClose(serverUrl, publicKey, initiativeId, new Date(closesAt * 1000).toISOString());
      } catch (err) {
        console.error('Failed to save the new closing time:', err);
        setFailed(t('pathway.voteSetup.closeSaveFailed', 'The new closing time could not be saved. Nothing about this issue has changed. Try again.'));
        noteStarted(initiativeId, false);
        setStep(null);
        return;
      }
    }
    try {
      await startSecretVote(serverUrl, publicKey, {
        initiativeId,
        communityId,
        voters,
        labels,
        credits,
        closesAt,
        onStep: setStep,
      });
      await onChanged();
    } catch (err) {
      console.error('Failed to set up the secret vote:', err);
      // With a plan, an open ballot that came first makes this an open vote (see `gap`).
      if (plan && err instanceof Error && /voted in the open/i.test(err.message)) { setVotedFirst(true); return; }
      setFailed(t('mechanisms.secret.setupFailed', 'The secret vote could not be set up. Nothing about this issue has changed. Try again.'));
    } finally {
      noteStarted(initiativeId, false);
      setStep(null);
    }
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
          min={localInput(new Date(shownAt + MIN_OPEN_SECONDS * 1000))}
          onChange={(e) => setCloses(e.target.value)}
          disabled={step !== null}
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
      {cutOff && !step && (
        <Banner tone="info">
          {t('pathway.voteSetup.cutOff', 'The last set-up on this device did not finish, probably because the page was closed or the phone went to sleep. Nothing about this issue changed. Set it up again.')}
        </Banner>
      )}
      {step && (
        <WaitSteps
          steps={SETUP_STEPS.map((s) => stepText[s])}
          at={SETUP_STEPS.indexOf(step)}
          note={t('pathway.voteSetup.waitNote', 'Keep this page open and your phone awake until every step is done. It can take a few minutes.')}
        />
      )}
      {failed && <Banner tone="error">{failed}</Banner>}
      <Button fullWidth loading={step !== null} disabled={!valid} onClick={() => void setUp()}>
        {t('mechanisms.secret.setup', 'Set up the secret vote')}
      </Button>
      {!plan && (
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={step !== null}>
          {t('common.cancel', 'Cancel')}
        </Button>
      )}
    </div>
  );
};

export default SecretVoteOrganizer;
