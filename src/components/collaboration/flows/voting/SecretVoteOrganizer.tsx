import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLoadWhenReady } from '../../../../hooks/useLoadWhenReady';
import { useAppSelector } from '../../../../store/hooks';
import { useT } from '../../../../i18n';
import { Banner, Button } from '../../../shared';
import { useCommunityTrust } from '../../../../hooks/useCommunityTrust';
import { canParticipate } from '../../../../services/trustModel';
import { getInitiativeRoles, isAuthorOrCoAuthor } from '../../../../services/initiativeRoles';
import { startSecretVote } from '../../../../services/secretVote';
import { admitVoters, notYetAdmitted, type BallotLink, type SetupStep } from '../../../../services/contracts/secretBallot';
import styles from './SecretVote.module.scss';

interface SecretVoteOrganizerProps {
  initiativeId: string;
  communityId: string;
  /** The issue's secret ballot, once it has one. */
  link: BallotLink | null;
  /** Whether a secret vote can still be set up: nobody has voted in the open. */
  canSetUp: boolean;
  /** The solutions on the ballot, by id, in ballot order. */
  solutionIds: string[];
  /** Each voter's credits, as the open vote would give them. */
  credits: number;
  onChanged: () => Promise<void> | void;
}

const DAY_MS = 24 * 3600 * 1000;
const DEFAULT_MIN_ROLL = 5;
/** The shortest vote the card offers. */
const MIN_OPEN_SECONDS = 600;

/** A local date and time in the form an `<input type="datetime-local">` takes. */
const localInput = (date: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

/**
 * What an issue's authors see of its secret vote: the card that sets it up
 * (before anyone has voted), and afterwards the members who still have to be
 * put on its voter list. Renders nothing for anyone else.
 */
const SecretVoteOrganizer: React.FC<SecretVoteOrganizerProps> = ({ initiativeId, communityId, link, canSetUp, solutionIds, credits, onChanged }) => {
  const t = useT();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const { ruleFor, trustOf, isReady } = useCommunityTrust(communityId);
  const [isAuthor, setIsAuthor] = useState(false);
  const [open, setOpen] = useState(false);
  const [shownAt] = useState(() => Date.now());
  const [closes, setCloses] = useState(() => localInput(new Date(Date.now() + 7 * DAY_MS)));
  const [minRoll, setMinRoll] = useState(DEFAULT_MIN_ROLL);
  const [step, setStep] = useState<SetupStep | null>(null);
  const [failed, setFailed] = useState('');
  const [missing, setMissing] = useState<string[]>([]);
  const [admitting, setAdmitting] = useState(false);

  useEffect(() => {
    if (!serverUrl || !publicKey) return;
    let cancelled = false;
    getInitiativeRoles(serverUrl, publicKey, initiativeId).then((roles) => {
      if (!cancelled) setIsAuthor(isAuthorOrCoAuthor(roles, publicKey));
    });
    return () => { cancelled = true; };
  }, [serverUrl, publicKey, initiativeId]);

  // Who may vote: the members the community's rule for the Vote stage lets take part.
  const voters = useMemo(
    () => (isReady && Array.isArray(members) ? members.filter((m) => canParticipate(ruleFor('vote'), trustOf(m), true)) : []),
    [isReady, members, ruleFor, trustOf],
  );

  const findMissing = useCallback(async () => {
    // Only the member whose node holds the ballot can change its voter list.
    if (!link || !publicKey || link.agent.toLowerCase() !== publicKey.toLowerCase() || voters.length === 0) return;
    try {
      setMissing(await notYetAdmitted(link, voters));
    } catch (err) {
      console.error('Failed to read the voter list:', err);
    }
  }, [link, publicKey, voters]);
  useLoadWhenReady(findMissing);

  if (!isAuthor || !serverUrl || !publicKey) return null;

  // ── The vote is set up: keep its voter list in step with the community ──
  if (link) {
    if (missing.length === 0) return null;
    const admit = async () => {
      setAdmitting(true);
      setFailed('');
      try {
        await admitVoters(link, missing);
        setMissing([]);
        await onChanged();
      } catch (err) {
        console.error('Failed to add voters:', err);
        setFailed(t('mechanisms.secret.admitFailed', 'The voter list could not be changed. Try again.'));
      } finally {
        setAdmitting(false);
      }
    };
    return (
      <div className={styles.stack}>
        <Banner tone="info" title={t('mechanisms.secret.admitTitle', '{n} members are not on the voter list', { n: missing.length })}>
          {t('mechanisms.secret.admitBody', 'They joined, or became eligible, after the vote was set up.')}
          <div className={styles.below}>
            <Button size="sm" loading={admitting} onClick={() => void admit()}>{t('mechanisms.secret.admit', 'Add them')}</Button>
          </div>
        </Banner>
        {failed && <Banner tone="error">{failed}</Banner>}
      </div>
    );
  }

  if (!canSetUp) return null;

  const closesAt = Math.floor(new Date(closes).getTime() / 1000);
  const floor = Math.max(2, Math.min(minRoll, voters.length));
  const valid = Number.isFinite(closesAt) && closesAt > shownAt / 1000 + MIN_OPEN_SECONDS && voters.length >= 2 && solutionIds.length > 0;

  const stepText: Record<SetupStep, string> = {
    creating: t('mechanisms.secret.stepCreating', 'Creating the ballot on your node…'),
    admitting: t('mechanisms.secret.stepAdmitting', 'Writing the voter list…'),
    opening: t('mechanisms.secret.stepOpening', 'Opening the vote…'),
    boxes: t('mechanisms.secret.stepBoxes', 'Asking the ballot boxes to carry it…'),
    linking: t('mechanisms.secret.stepLinking', 'Linking it to this issue…'),
  };

  const setUp = async () => {
    setFailed('');
    setStep('creating');
    try {
      await startSecretVote(serverUrl, publicKey, {
        initiativeId,
        voters,
        labels: solutionIds,
        credits,
        closesAt,
        minRoll: floor,
        onStep: setStep,
      });
      await onChanged();
    } catch (err) {
      console.error('Failed to set up the secret vote:', err);
      setFailed(t('mechanisms.secret.setupFailed', 'The secret vote could not be set up. Nothing about this issue has changed. Try again.'));
    } finally {
      setStep(null);
    }
  };

  if (!open) {
    return (
      <Banner tone="info" title={t('mechanisms.secret.offerTitle', 'This vote is open: everyone can see who voted for what')}>
        {t('mechanisms.secret.offerBody', 'As an author you can make it a secret ballot, as long as nobody has voted.')}
        <div className={styles.below}>
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{t('mechanisms.secret.offer', 'Make it secret')}</Button>
        </div>
      </Banner>
    );
  }

  return (
    <div className={styles.card}>
      <p className={styles.cardTitle}>{t('mechanisms.secret.setupTitle', 'Set up a secret vote')}</p>
      <p className={styles.cardText}>
        {t('mechanisms.secret.setupBody', 'Members vote with a ballot that names nobody. The totals stay sealed until the closing time, then anyone can check the count. The closing time and the solutions on the ballot cannot be changed afterwards.')}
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
      <label className={styles.field}>
        <span className={styles.label}>{t('mechanisms.secret.minRollLabel', 'Members needed before voting opens')}</span>
        <input
          className={styles.input}
          type="number"
          inputMode="numeric"
          min={2}
          max={Math.max(2, voters.length)}
          value={voters.length >= 2 ? Math.min(minRoll, voters.length) : minRoll}
          onChange={(e) => setMinRoll(Number(e.target.value))}
          disabled={step !== null}
        />
        <span className={styles.small}>
          {t('mechanisms.secret.minRollHint', 'Voting opens once this many members have taken a ballot paper. More protects the first voters better. Too many can keep the vote from opening.')}
        </span>
      </label>
      <p className={styles.small}>
        {t('mechanisms.secret.setupSummary', '{voters} members can vote on {solutions} solutions.', { voters: voters.length, solutions: solutionIds.length })}
      </p>
      {step && <p className={styles.progress} role="status">{stepText[step]}</p>}
      {failed && <Banner tone="error">{failed}</Banner>}
      <Button fullWidth loading={step !== null} disabled={!valid} onClick={() => void setUp()}>
        {t('mechanisms.secret.setup', 'Set up the secret vote')}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={step !== null}>
        {t('common.cancel', 'Cancel')}
      </Button>
    </div>
  );
};

export default SecretVoteOrganizer;
