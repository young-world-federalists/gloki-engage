import React, { useState, useCallback, useRef } from 'react';
import { ThumbsUp, ThumbsDown, Check } from 'lucide-react';
import { useFlowContract } from '../shared/useFlowContract';
import { useContractSync } from '../shared/useContractSync';
import * as api from './problemVoteApi';
import { useAppSelector, useAppDispatch } from '../../../../store/hooks';
import { setInitiativeTally } from '../../../../store/slices/communitiesSlice';
import { isDemoDataMode } from '../../../../services/dataMode';
const problemVoteCode = '';import { sanitizeExternalUrl } from '../../../../utils/urlSafety';
import { getCountryByCode, getCountryName } from '../../../../utils/countries';
import { useI18n } from '../../../../i18n';
import { ProgressBar } from '../../../shared';
import styles from './ProblemVoteFlow.module.scss';
import { useLoadWhenReady } from '../../../../hooks/useLoadWhenReady';
import { reportError } from '../../../../services/errorText';
import { useFailure } from '../../../../hooks/useFailure';
import { NextStepLine } from '../../StageAdvanceBar';

interface ProblemVoteFlowProps {
  instanceId: string;
  description: string;
  evidenceLinks: string[];
  countries: string[];
  communityMemberCount: number;
  parentContractId?: string;
  stageKey?: string;
}

interface Tally {
  up: number;
  down: number;
  total: number;
}

const ProblemVoteFlow: React.FC<ProblemVoteFlowProps> = ({
  instanceId,
  description,
  evidenceLinks,
  countries,
  communityMemberCount,
  parentContractId,
  stageKey,
}) => {
  const { t, tn, locale } = useI18n();
  const fail = useFailure();
  const { contractId, isReady, isDeploying, hasError, errorMessage, statusMessage, retry } = useFlowContract(
    instanceId, 'problem_vote', 'problem_vote_contract.py', problemVoteCode, parentContractId, stageKey,
  );
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const dispatch = useAppDispatch();

  const [tally, setTally] = useState<Tally>({ up: 0, down: 0, total: 0 });
  const [myVote, setMyVote] = useState<'up' | 'down' | null>(null);
  const [voting, setVoting] = useState(false);
  // The buttons stay pressable while an answer is on its way (they keep focus);
  // this stops a second press from sending another.
  const votingNow = useRef(false);

  const fetchData = useCallback(async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    try {
      const tallyRes = (await api.getTally(serverUrl, publicKey, contractId)) as Tally | null;
      const resolvedTally = tallyRes || { up: 0, down: 0, total: 0 };
      setTally(resolvedTally);
      // Publish to Redux too: useInitiativePost's readiness banner + advance-bar
      // gate (a separate component subtree, fetched once on its own mount) reads
      // from here, so voting updates them immediately instead of only on reload.
      dispatch(setInitiativeTally({ initiativeId: parentContractId || contractId, tally: resolvedTally }));

      try {
        const myVoteRes = await api.getMyVote(serverUrl, publicKey, contractId);
        setMyVote(myVoteRes === 'up' ? 'up' : myVoteRes === 'down' ? 'down' : null);
      } catch {
        // Backward compatibility for contracts deployed before get_my_vote existed.
        const votesRes = await api.getVotes(serverUrl, publicKey, contractId);
        const votes = (votesRes as Record<string, string>) || {};
        setMyVote(votes[publicKey] === 'up' ? 'up' : votes[publicKey] === 'down' ? 'down' : null);
      }
    } catch (err) {
      reportError('ProblemVoteFlow', err);
    }
  }, [serverUrl, publicKey, contractId, parentContractId, dispatch]);

  useLoadWhenReady(fetchData, isReady);

  // Real contracts: no refetch after the write below — this SSE listener is
  // the only thing that refreshes afterward, for the write's own confirmation
  // event same as anyone else's. Demo contracts emit no events at all, so
  // handleVote below falls back to a direct refetch for those.
  useContractSync(contractId, fetchData);

  const handleVote = async (direction: 'up' | 'down') => {
    if (!serverUrl || !publicKey || !contractId || voting || votingNow.current) return;
    votingNow.current = true;
    setVoting(true);

    // Optimistic update
    const prevTally = { ...tally };
    const prevVote = myVote;
    if (myVote === direction) {
      // Removing vote
      setTally({
        up: tally.up - (direction === 'up' ? 1 : 0),
        down: tally.down - (direction === 'down' ? 1 : 0),
        total: tally.total - 1,
      });
      setMyVote(null);
    } else {
      // Changing or new vote
      setTally({
        up: tally.up + (direction === 'up' ? 1 : 0) - (myVote === 'up' ? 1 : 0),
        down: tally.down + (direction === 'down' ? 1 : 0) - (myVote === 'down' ? 1 : 0),
        total: tally.total + (myVote === null ? 1 : 0),
      });
      setMyVote(direction);
    }

    try {
      if (prevVote === direction) {
        await api.removeVote(serverUrl, publicKey, contractId);
      } else if (direction === 'up') {
        await api.upvote(serverUrl, publicKey, contractId);
      } else {
        await api.downvote(serverUrl, publicKey, contractId);
      }
      // Demo contracts emit no SSE events — refetch directly, the only way a
      // demo write ever reconciles. Real contracts rely solely on
      // useContractSync above, which fires for this same write's own
      // confirmation event (and for any other client's writes too).
      if (isDemoDataMode()) await fetchData();
    } catch (err) {
      // Rollback on failure
      setTally(prevTally);
      setMyVote(prevVote);
      fail('ProblemVoteFlow', err, 'mechanisms.problem.voteFailed', 'We could not confirm your answer. {detail}');
    } finally {
      votingNow.current = false;
      setVoting(false);
    }
  };

  const thresholdMet = communityMemberCount > 0 && tally.up / communityMemberCount >= 0.50;
  // The bar's denominator: half the community, floored at 1 (a 0-member read must
  // not divide by zero). Value is clamped to it so aria-valuenow never exceeds
  // aria-valuemax once seconding passes the halfway mark (review S30 #1).
  const threshold = Math.max(Math.ceil(communityMemberCount * 0.50), 1);
  // A-4: the plain-language threshold line, relocated here from the floating <p>
  // in ProblemEngage so it captions the bar it explains — and doubles as the
  // ProgressBar's accessible name (A-3). The rule is the app's: the contract
  // lets the authors move on at any time, and the move button waits for it.
  const thresholdHint = thresholdMet
    ? t('pathway.problem.metHint', 'Enough members have seconded it.')
    : t('pathway.problem.rule', 'It can move on when at least half of the members have seconded it, the person who started it included.');
  const safeEvidenceLinks = evidenceLinks
    .map((link) => sanitizeExternalUrl(link))
    .filter((link): link is string => link !== null);

  if (hasError) return (
    <div className={styles.loading}>
      <p>{errorMessage || t('mechanisms.problem.setupError', 'Failed to set up voting.')}</p>
      <button onClick={retry} className={styles.retryBtn}>{t('common.retry', 'Try again')}</button>
    </div>
  );
  if (isDeploying || !isReady) return (
    <div className={styles.loading}>
      <div className={styles.spinner} />
      <p>{statusMessage || t('mechanisms.problem.settingUp', 'Setting up voting…')}</p>
    </div>
  );

  return (
    <div className={styles.container}>
      {/* Problem details */}
      {description && <p className={styles.description}>{description}</p>}
      {safeEvidenceLinks.length > 0 && (
        <div className={styles.evidence}>
          <h4>{t('mechanisms.problem.evidence', 'Evidence')}</h4>
          <ul>
            {safeEvidenceLinks.map((link, i) => (
              <li key={i}>
                <a href={link} target="_blank" rel="noopener noreferrer">{link}</a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {countries.length > 0 && (
        <div className={styles.countries}>
          {countries.map((code) => {
            const country = getCountryByCode(code);
            return (
              <span key={code} className={styles.chip} title={getCountryName(code, locale)}>
                {country.flag} {getCountryName(code, locale)}
              </span>
            );
          })}
        </div>
      )}

      {/* Voting */}
      <div className={styles.votingSection}>
        <h3>{t('mechanisms.problem.heading', 'Is this a shared problem?')}</h3>
        {/* While an answer is on its way the buttons are aria-disabled, not
            disabled: a disabled button drops keyboard focus to the page.
            handleVote ignores presses until the answer is in. */}
        <div className={styles.voteButtons}>
          <button
            className={`${styles.voteBtn} ${myVote === 'up' ? styles.active : ''}`}
            onClick={() => handleVote('up')}
            aria-disabled={voting || undefined}
            aria-pressed={myVote === 'up'}
          >
            {myVote === 'up' ? <Check size={18} aria-hidden="true" /> : <ThumbsUp size={18} aria-hidden="true" />}
            <span>{t('mechanisms.problem.second', 'Second it')}</span>
            <span className={styles.voteCount}>{tally.up}</span>
          </button>
          <button
            className={`${styles.voteBtn} ${myVote === 'down' ? styles.active : ''}`}
            onClick={() => handleVote('down')}
            aria-disabled={voting || undefined}
            aria-pressed={myVote === 'down'}
          >
            {myVote === 'down' ? <Check size={18} aria-hidden="true" /> : <ThumbsDown size={18} aria-hidden="true" />}
            <span>{t('mechanisms.problem.notForMe', 'Not for me')}</span>
            <span className={styles.voteCount}>{tally.down}</span>
          </button>
        </div>
        <p className={styles.recorded}>{t('mechanisms.problem.recorded', 'Recorded under your account. Anyone who can read this issue can look it up. You can undo it.')}</p>

        {/* Threshold progress toward the 50%-agreement bar. S30 A-3: the shared
            ProgressBar kit — was a bespoke track with a redundant gray end-line
            marker (thresholdMarker, left:100%) and zero ARIA. The kit brings
            role=progressbar + aria-valuenow/max. */}
        <div className={styles.thresholdSection}>
          <ProgressBar
            value={Math.min(tally.up, threshold)}
            max={threshold}
            label={thresholdHint}
            variant={thresholdMet ? 'success' : 'primary'}
            size="md"
          />
          <div className={styles.thresholdLabels}>
            <span>{tn('pathway.problem.secondedCount', tally.up, { one: '1 seconded', other: '{n} seconded' })}</span>
            <span className={styles.thresholdTarget}>
              {thresholdMet
                ? t('pathway.problem.met', 'Enough members have seconded')
                : t('mechanisms.problem.moreNeeded', '{n} more needed', {
                    n: Math.max(Math.ceil(communityMemberCount * 0.50) - tally.up, 0),
                  })}
            </span>
          </div>
          {/* A-4: the rule line, relocated from the floating <p> in ProblemEngage
              to caption the bar directly. aria-hidden — the ProgressBar's
              aria-label already announces this copy. Once met, the row above
              says so and the caption would repeat it. */}
          {!thresholdMet && <p className={styles.thresholdCaption} aria-hidden>{thresholdHint}</p>}
          {/* What comes next and who starts it, right under the count, so a
              member who just seconded reads it without scrolling. The bar
              below the card's vote shows it nowhere else at this step. */}
          {parentContractId && <NextStepLine issueId={parentContractId} stage="problem" ready={thresholdMet} />}
        </div>

        {myVote && (
          <p className={styles.yourVote}>
            {myVote === 'up'
              ? t('mechanisms.problem.youSeconded', 'You seconded this')
              : t('mechanisms.problem.youDeclined', 'You marked this “not for me”')}{'. '}
            <span className={styles.undoHint}>{t('pathway.problem.undo', 'Tap again to undo.')}</span>
          </p>
        )}
      </div>
    </div>
  );
};

export default ProblemVoteFlow;
