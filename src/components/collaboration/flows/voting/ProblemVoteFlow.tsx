import React, { useState, useCallback, useMemo, useRef } from 'react';
import { ThumbsUp, ThumbsDown, Check } from 'lucide-react';
import { useFlowContract } from '../shared/useFlowContract';
import { useContractSync } from '../shared/useContractSync';
import * as api from './problemVoteApi';
import { useAppSelector, useAppDispatch } from '../../../../store/hooks';
import { setInitiativeTally } from '../../../../store/slices/communitiesSlice';
import { isDemoDataMode } from '../../../../services/dataMode';
import { pathwayFormat } from '../../../../services/pathway/progressMessages';
import { namedAndOthers, seconders, secondsNeeded } from '../../../../services/pathway/problemForm';
import { usePersonNames } from '../../../../hooks/usePersonNames';
import { publicNameFor } from '../../../../utils/displayName';
import { useI18n } from '../../../../i18n';
import { ProgressBar } from '../../../shared';
import styles from './ProblemVoteFlow.module.scss';
import { useLoadWhenReady } from '../../../../hooks/useLoadWhenReady';
import { reportError } from '../../../../services/errorText';
import { useFailure } from '../../../../hooks/useFailure';
import { NextStepLine } from '../../StageAdvanceBar';

const problemVoteCode = '';

interface ProblemVoteFlowProps {
  instanceId: string;
  communityMemberCount: number;
  parentContractId?: string;
  stageKey?: string;
  /** The issue's community: whose names to read for "Seconded by …". */
  communityId?: string;
  /** The issue has moved on from the Problem step: the answers stay readable, the buttons do nothing. */
  closed?: boolean;
}

interface Tally {
  up: number;
  down: number;
  total: number;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * "Is this a shared problem?": "Second it" and "Not for me", who seconded it
 * (by name; "Not for me" never is), and the rule with its numbers ("{up} of
 * {m} members have seconded it. It needs {needed}: half the members.").
 */
const ProblemVoteFlow: React.FC<ProblemVoteFlowProps> = ({
  instanceId,
  communityMemberCount,
  parentContractId,
  stageKey,
  communityId,
  closed = false,
}) => {
  const { t, tn, locale } = useI18n();
  const fail = useFailure();
  const { contractId, isReady, isDeploying, hasError, errorMessage, statusMessage, retry } = useFlowContract(
    instanceId, 'problem_vote', 'problem_vote_contract.py', problemVoteCode, parentContractId, stageKey,
  );
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const dispatch = useAppDispatch();
  const fmt = useMemo(() => pathwayFormat(locale), [locale]);

  const [tally, setTally] = useState<Tally>({ up: 0, down: 0, total: 0 });
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [myVote, setMyVote] = useState<'up' | 'down' | null>(null);
  const [voting, setVoting] = useState(false);
  // The buttons stay pressable while an answer is on its way (they keep focus);
  // this stops a second press from sending another.
  const votingNow = useRef(false);

  const fetchData = useCallback(async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    try {
      const [tallyRes, votesRes] = await Promise.all([
        api.getTally(serverUrl, publicKey, contractId) as Promise<Tally | null>,
        // Who answered what: the names. Without them the buttons still work.
        (api.getVotes(serverUrl, publicKey, contractId) as Promise<Record<string, string> | null>).catch((err) => {
          reportError('ProblemVoteFlow', err);
          return null;
        }),
      ]);
      const resolvedTally = tallyRes || { up: 0, down: 0, total: 0 };
      setTally(resolvedTally);
      // Published for the readers of this issue's tally elsewhere (the move
      // bar, the cards), so they change on an answer, not only on a reload.
      dispatch(setInitiativeTally({ initiativeId: parentContractId || contractId, tally: resolvedTally }));
      let mine: unknown;
      if (votesRes && typeof votesRes === 'object') {
        setVotes(votesRes);
        mine = Object.entries(votesRes).find(([voter]) => same(voter, publicKey))?.[1];
      } else {
        mine = await api.getMyVote(serverUrl, publicKey, contractId);
      }
      setMyVote(mine === 'up' ? 'up' : mine === 'down' ? 'down' : null);
    } catch (err) {
      reportError('ProblemVoteFlow', err);
    }
  }, [serverUrl, publicKey, contractId, parentContractId, dispatch]);

  useLoadWhenReady(fetchData, isReady);

  // Real contracts: no refetch after the write below. This listener refreshes
  // for the write's own confirmation event, as for anyone else's. Demo
  // contracts send no events, so handleVote reads again itself there.
  useContractSync(contractId, fetchData);

  // Who seconded, by name: the reader first ("you"), people with no name to
  // show counted among the others.
  const upIds = useMemo(() => seconders(votes, publicKey), [votes, publicKey]);
  usePersonNames(upIds, communityId);

  const handleVote = async (direction: 'up' | 'down') => {
    if (closed || !serverUrl || !publicKey || !contractId || voting || votingNow.current) return;
    votingNow.current = true;
    setVoting(true);

    // Optimistic update
    const prevTally = { ...tally };
    const prevVotes = votes;
    const prevVote = myVote;
    const others = Object.fromEntries(Object.entries(votes).filter(([voter]) => !same(voter, publicKey)));
    if (myVote === direction) {
      setTally({
        up: tally.up - (direction === 'up' ? 1 : 0),
        down: tally.down - (direction === 'down' ? 1 : 0),
        total: tally.total - 1,
      });
      setVotes(others);
      setMyVote(null);
    } else {
      setTally({
        up: tally.up + (direction === 'up' ? 1 : 0) - (myVote === 'up' ? 1 : 0),
        down: tally.down + (direction === 'down' ? 1 : 0) - (myVote === 'down' ? 1 : 0),
        total: tally.total + (myVote === null ? 1 : 0),
      });
      setVotes({ ...others, [publicKey]: direction });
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
      if (isDemoDataMode()) await fetchData();
    } catch (err) {
      setTally(prevTally);
      setVotes(prevVotes);
      setMyVote(prevVote);
      fail('ProblemVoteFlow', err, 'mechanisms.problem.voteFailed', 'We could not confirm your answer. {detail}');
    } finally {
      votingNow.current = false;
      setVoting(false);
    }
  };

  const members = communityMemberCount;
  const needed = secondsNeeded(members);
  const thresholdMet = members > 0 && tally.up >= needed;
  // The rule with its numbers, once the member count is in; the bar's accessible name too.
  const ruleLine = members <= 0
    ? t('pathway.problem.rule', 'It can move on when at least half of the members have seconded it, the person who started it included.')
    : thresholdMet
      ? tn('pathway.problem.ruleMet', tally.up, {
          one: '{up} of {m} members has seconded it. Enough members share this problem.',
          other: '{up} of {m} members have seconded it. Enough members share this problem.',
        }, { up: tally.up, m: members })
      : tn('pathway.problem.ruleCount', tally.up, {
          one: '{up} of {m} members has seconded it. It needs {needed}: half the members.',
          other: '{up} of {m} members have seconded it. It needs {needed}: half the members.',
        }, { up: tally.up, m: members, needed });

  const nameOf = (id: string): string =>
    publicKey && same(id, publicKey) ? t('pathway.shared.youInline', 'you') : publicNameFor(profiles[id]);
  const { names, others } = namedAndOthers(upIds, nameOf);
  const secondedLine = upIds.length === 0
    ? null
    : names.length === 0
      ? tn('pathway.problem.secondedByCount', others, { one: 'Seconded by 1 member.', other: 'Seconded by {n} members.' })
      : others === 0
        ? t('pathway.problem.secondedBy', 'Seconded by {names}.', { names: fmt.list(names) })
        : tn('pathway.problem.secondedByMore', others, {
            one: 'Seconded by {names} and 1 other.',
            other: 'Seconded by {names} and {n} others.',
          }, { names: names.join(', ') });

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

  const busy = voting || closed;
  return (
    <div className={styles.container}>
      <div>
        <h3 className={styles.heading}>{t('mechanisms.problem.heading', 'Is this a shared problem?')}</h3>
        {closed && <p className={styles.closed}>{t('pathway.problem.closed', 'This step is closed. You can still read it.')}</p>}
        {/* While an answer is on its way the buttons are aria-disabled, not
            disabled: a disabled button drops keyboard focus to the page.
            handleVote ignores presses until the answer is in. */}
        <div className={styles.voteButtons}>
          <button
            type="button"
            data-pathway="first-item"
            className={`${styles.voteBtn} ${myVote === 'up' ? styles.active : ''}`}
            onClick={() => void handleVote('up')}
            aria-disabled={busy || undefined}
            aria-pressed={myVote === 'up'}
          >
            {myVote === 'up' ? <Check size={18} aria-hidden="true" /> : <ThumbsUp size={18} aria-hidden="true" />}
            <span>{t('mechanisms.problem.second', 'Second it')}</span>
            <span className={styles.voteCount}>{tally.up}</span>
          </button>
          <button
            type="button"
            className={`${styles.voteBtn} ${myVote === 'down' ? styles.active : ''}`}
            onClick={() => void handleVote('down')}
            aria-disabled={busy || undefined}
            aria-pressed={myVote === 'down'}
          >
            {myVote === 'down' ? <Check size={18} aria-hidden="true" /> : <ThumbsDown size={18} aria-hidden="true" />}
            <span>{t('mechanisms.problem.notForMe', 'Not for me')}</span>
            <span className={styles.voteCount}>{tally.down}</span>
          </button>
        </div>
        {!closed && (
          <p className={styles.recorded}>{t('mechanisms.problem.recorded', 'Recorded under your account. Anyone who can read this issue can look it up. You can undo it.')}</p>
        )}

        <div className={styles.thresholdSection}>
          {secondedLine && <p className={styles.seconded}>{secondedLine}</p>}
          <ProgressBar
            value={Math.min(tally.up, needed)}
            max={needed}
            label={ruleLine}
            variant={thresholdMet ? 'success' : 'primary'}
            size="md"
          />
          {/* The bar's accessible name already says it. */}
          <p className={styles.rule} aria-hidden>{ruleLine}</p>
          {/* What comes next and who starts it, right under the count. */}
          {parentContractId && !closed && <NextStepLine issueId={parentContractId} stage="problem" ready={thresholdMet} />}
        </div>

        {myVote && !closed && (
          <p className={styles.yourVote}>
            {myVote === 'up'
              ? t('mechanisms.problem.youSeconded', 'You seconded this')
              : t('mechanisms.problem.youDeclined', 'You marked this “not for me”')}{'. '}
            {t('pathway.problem.undo', 'Tap again to undo.')}
          </p>
        )}
      </div>
    </div>
  );
};

export default ProblemVoteFlow;
