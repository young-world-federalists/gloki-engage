import React, { useState, useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { ThumbsUp, ThumbsDown, Check } from 'lucide-react';
import { useFlowContract } from '../shared/useFlowContract';
import { useContractSync } from '../shared/useContractSync';
import * as api from './problemVoteApi';
import { useAppSelector, useAppDispatch } from '../../../../store/hooks';
import { setInitiativeTally } from '../../../../store/slices/communitiesSlice';
import { isDemoDataMode } from '../../../../services/dataMode';
import { SHORT, msgText, pathwayFormat } from '../../../../services/pathway/progressMessages';
import { othersSeconding, shortSecondsNeeded } from '../../../../services/pathway/shortPath';
import { namedAndOthers, seconders, secondsNeeded } from '../../../../services/pathway/problemForm';
import { usePersonNames } from '../../../../hooks/usePersonNames';
import { publicNameFor } from '../../../../utils/displayName';
import { useI18n } from '../../../../i18n';
import { ProgressBar } from '../../../shared';
import { clearDraft, readDraft, writeDraft } from '../../../../services/drafts';
import { readOrder } from '../../../../services/pathway/readOrder';
import styles from './ProblemVoteFlow.module.scss';
import { useLoadWhenReady } from '../../../../hooks/useLoadWhenReady';
import { reportError } from '../../../../services/errorText';
import { useFailure } from '../../../../hooks/useFailure';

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
  /**
   * The issue page's box carries "Second it" and "Not for me" (PLAN.md 5.5.1): this flow then
   * shows who seconded it and the rule, without its own heading, buttons and answer lines.
   */
  answerInBox?: boolean;
  /** Told the reader's answer and how to change it, whenever either changes; null once gone. */
  onAnswer?: (answer: ProblemAnswer | null) => void;
  /** After each of the reader's own answers that went through (a demo page reads its issue again). */
  onWrote?: () => void;
  /**
   * "Ask others to second it" (the issue page's share button), given how many more seconds the
   * problem needs. Shown to a reader who seconded it, while the step is open and short of seconds.
   */
  askOthers?: (missing: number) => React.ReactNode;
  /**
   * A short issue (docs/SHORT_PATHWAY.md): "This matters to me", and solutions can open once one in
   * five members besides the starter agree. Absent or null: today's words and rule.
   */
  short?: { starterId: string } | null;
}

/** The reader's answer to the problem, for the box that offers the two buttons. */
export interface ProblemAnswer {
  mine: 'up' | 'down' | null;
  /** An answer is on its way: a press does nothing until it is in. */
  busy: boolean;
  /** The same answer again takes it back. */
  answer: (direction: 'up' | 'down') => void;
}

interface Tally {
  up: number;
  down: number;
  total: number;
}

/** The answers this page is sending now, by contract: they go on when the reader looks at another screen. */
const sendingNow = new Set<string>();
const sendingWatchers = new Set<() => void>();
function setSendingNow(contractId: string, sending: boolean): void {
  if (sending) sendingNow.add(contractId);
  else sendingNow.delete(contractId);
  sendingWatchers.forEach((changed) => changed());
}
const watchSending = (changed: () => void) => {
  sendingWatchers.add(changed);
  return () => { sendingWatchers.delete(changed); };
};
// The answer on its way, kept in this tab until it is in: if the page closes first, the reader is told on their
// return. Compared with the read every reader makes; nothing is asked for it.
const sentFrom = (contractId: string) => `answer.${contractId}`;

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
  answerInBox = false,
  onAnswer,
  onWrote,
  askOthers,
  short = null,
}) => {
  const { t, tn, locale } = useI18n();
  const fail = useFailure();
  const { contractId, isReady, isDeploying, hasError, errorMessage, statusMessage, retry } = useFlowContract(
    instanceId, 'problem_vote', 'problem_vote_contract.py', problemVoteCode, parentContractId, stageKey,
  );
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const memberIds = useAppSelector((s) => (communityId ? s.communities.communityMembers[communityId] : undefined));
  const dispatch = useAppDispatch();
  const fmt = useMemo(() => pathwayFormat(locale), [locale]);

  const [heldTally, setTally] = useState<Tally>({ up: 0, down: 0, total: 0 });
  const [heldVotes, setVotes] = useState<Record<string, string>>({});
  // The answers were read at least once (a short issue counts them; the tally cannot leave the starter out).
  const [votesKnown, setVotesKnown] = useState(false);
  const [heldVote, setMyVote] = useState<'up' | 'down' | null>(null);
  // The reader's answer is known once the first read is in (the box reads it itself until then).
  const [answerKnown, setAnswerKnown] = useState(false);
  // What stood before an answer that is on its way. It stays on the page until the answer is in: a first
  // answer waits some seconds for the reader's node to join, and nobody may think that it is saved.
  const [before, setBefore] = useState<{ tally: Tally; votes: Record<string, string>; mine: 'up' | 'down' | null } | null>(null);
  // Also an answer that was on its way when the reader left this screen and came back.
  const sending = useSyncExternalStore(watchSending, () => !!contractId && sendingNow.has(contractId));
  const voting = before !== null || sending;
  const tally = before?.tally ?? heldTally;
  const votes = before?.votes ?? heldVotes;
  const myVote = before ? before.mine : heldVote;
  const [reads] = useState(readOrder);
  // How many reads the page has shown: after a failed answer, one that came meanwhile stands.
  const shown = useRef(0);
  // The last read failed: before a first good one, that is said, never "0 members have seconded it".
  const [unread, setUnread] = useState(false);
  // The buttons stay pressable while an answer is on its way (they keep focus);
  // this stops a second press from sending another.
  const votingNow = useRef(false);

  const fetchData = useCallback(async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    const turn = reads.start();
    try {
      const [tallyRes, votesRes] = await Promise.all([
        api.getTally(serverUrl, publicKey, contractId) as Promise<Tally | null>,
        // Who answered what: the names. Without them the buttons still work.
        (api.getVotes(serverUrl, publicKey, contractId) as Promise<Record<string, string> | null>).catch((err) => {
          reportError('ProblemVoteFlow', err);
          return null;
        }),
      ]);
      let mine: unknown;
      if (votesRes && typeof votesRes === 'object') {
        mine = Object.entries(votesRes).find(([voter]) => same(voter, publicKey))?.[1];
      } else {
        mine = await api.getMyVote(serverUrl, publicKey, contractId);
      }
      // A slow read never undoes a newer one.
      if (!reads.lands(turn)) return;
      shown.current++;
      const resolvedTally = tallyRes || { up: 0, down: 0, total: 0 };
      setTally(resolvedTally);
      // Published for the readers of this issue's tally elsewhere (the move
      // bar, the cards), so they change on an answer, not only on a reload.
      dispatch(setInitiativeTally({ initiativeId: parentContractId || contractId, tally: resolvedTally }));
      if (votesRes && typeof votesRes === 'object') {
        setVotes(votesRes);
        setVotesKnown(true);
      }
      setMyVote(mine === 'up' ? 'up' : mine === 'down' ? 'down' : null);
      setAnswerKnown(true);
    } catch (err) {
      reportError('ProblemVoteFlow', err);
      setUnread(true);
    }
  }, [serverUrl, publicKey, contractId, parentContractId, dispatch, reads]);

  useLoadWhenReady(fetchData, isReady);

  // Real contracts: no refetch after the write below. This listener refreshes
  // for the write's own confirmation event, as for anyone else's. Demo
  // contracts send no events, so handleVote reads again itself there.
  // It also catches up when events may have been lost, and with the issue page's
  // re-read for a reader whose node holds nothing (it reads no ballot).
  useContractSync(contractId, fetchData, { catchUp: true });

  // The answer is in, perhaps sent before the reader left and came back. A real contract's own event brings
  // it, as above, and nothing is read here; demo contracts send no events.
  const wasSending = useRef(false);
  useEffect(() => {
    const ended = wasSending.current && !sending;
    wasSending.current = sending;
    if (ended && isDemoDataMode()) void fetchData().then(() => onWrote?.());
  }, [sending, fetchData, onWrote]);

  // Who seconded, by name: the reader first ("you"), people with no name to
  // show counted among the others.
  const upIds = useMemo(() => seconders(votes, publicKey), [votes, publicKey]);
  usePersonNames(upIds, communityId);

  // Closing the page now would lose the answer: the browser asks first.
  useEffect(() => {
    if (!voting) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [voting]);
  // An answer that was on its way when the page closed.
  const [answeredAgain, setAnsweredAgain] = useState(false);
  const cutOff = useMemo(
    () => (contractId && !sendingNow.has(contractId) ? readDraft<string>(sentFrom(contractId), 'problem') : null),
    [contractId],
  );
  const unsent = !!cutOff && !answeredAgain && answerKnown && !closed && (myVote ?? 'none') !== cutOff;

  const handleVote = async (direction: 'up' | 'down') => {
    if (closed || !serverUrl || !publicKey || !contractId || voting || votingNow.current) return;
    votingNow.current = true;
    setBefore({ tally, votes, mine: myVote });
    setAnsweredAgain(true);
    setSendingNow(contractId, true);
    writeDraft(sentFrom(contractId), 'problem', myVote === direction ? 'none' : direction);

    // Worked out now, shown once the answer is in.
    const prevTally = { ...tally };
    const prevVotes = votes;
    const prevVote = myVote;
    const shownBefore = shown.current;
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
      onWrote?.();
    } catch (err) {
      // It may have gone in all the same: then its event has brought it, or a later read for every reader will.
      // Nothing is read here: no request may follow from someone's answer.
      if (shown.current === shownBefore) {
        setTally(prevTally);
        setVotes(prevVotes);
        setMyVote(prevVote);
      }
      fail('ProblemVoteFlow', err, 'mechanisms.problem.voteFailed', 'We could not confirm your answer. {detail}');
    } finally {
      setSendingNow(contractId, false);
      clearDraft(sentFrom(contractId), 'problem');
      votingNow.current = false;
      setBefore(null);
    }
  };

  // The box's two buttons answer through this flow: one answer, one tally, whichever button is pressed.
  const latestVote = useRef(handleVote);
  useEffect(() => {
    latestVote.current = handleVote;
  });
  const answer = useCallback((direction: 'up' | 'down') => {
    void latestVote.current(direction);
  }, []);
  const canAnswer = isReady && !isDeploying && !hasError && !closed && !!contractId;
  useEffect(() => {
    onAnswer?.(canAnswer && answerKnown ? { mine: myVote, busy: voting, answer } : null);
  }, [onAnswer, canAnswer, answerKnown, myVote, voting, answer]);
  useEffect(() => () => onAnswer?.(null), [onAnswer]);

  const members = communityMemberCount;
  // A short issue counts the people besides its starter. When who answered cannot be read, or who
  // started it, one is taken off the tally: never a count that is too high.
  const counted = !short
    ? tally.up
    : votesKnown && short.starterId
      ? othersSeconding(votes, short.starterId, Array.isArray(memberIds) && memberIds.length > 0 ? memberIds : null)
      : Math.max(tally.up - 1, 0);
  const needed = short ? shortSecondsNeeded(members) : secondsNeeded(members);
  const thresholdMet = members > 0 && counted >= needed;
  // The rule with its numbers, once the member count is in; the bar's accessible name too.
  const alone = members === 1 && Array.isArray(memberIds) && memberIds.some((id) => same(id, publicKey ?? ''));
  const shortRule = members <= 0
    ? t('council.p.page.rule', 'Solutions can open once one in five members, and at least two, besides the person who started it, say it matters.')
    : needed === 0
      // A community of one needs nobody else.
      ? (alone ? msgText(t, tn, SHORT.matterAlone()) : '')
      : thresholdMet
        ? t('council.p.page.ruleMet', 'Enough people say it matters: {a}, not counting the person who started it.', { a: counted })
        : tn('council.p.page.ruleCount', needed, {
            // One person is needed only while nobody has said it yet.
            one: '1 person needs to say it matters, not counting the person who started it.',
            other: '{a} of the {n} people needed say it matters, not counting the person who started it.',
          }, { a: counted });
  const ruleLine = short ? shortRule : members <= 0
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
  const mattersLine = names.length === 0
    ? tn('council.p.page.mattersCount', others, { one: 'It matters to 1 member.', other: 'It matters to {n} members.' })
    : others === 0
      ? t('council.p.page.mattersNames', 'It matters to {names}.', { names: fmt.list(names) })
      : tn('council.p.page.mattersNamesMore', others, {
          one: 'It matters to {names} and 1 other.',
          other: 'It matters to {names} and {n} others.',
        }, { names: names.join(', ') });
  // How many said it is not for them: a number, never who. Members alone, as in the count that agrees.
  const listed = Array.isArray(memberIds) && memberIds.length > 0 ? memberIds : null;
  const notForMe = votesKnown
    ? Object.entries(votes).filter(([id, vote]) => vote === 'down' && (!listed || listed.some((m) => same(m, id)))).length
    : tally.down;
  const secondedLine = upIds.length === 0
    ? null
    : short
    ? mattersLine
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

  if (unread && !answerKnown) return (
    <div className={styles.loading}>
      <p role="status">{t('pathway.vote.readFailed', 'We could not read this just now. Check your connection and try again.')}</p>
      <button type="button" onClick={() => void fetchData()} className={styles.retryBtn}>{t('common.retry', 'Try again')}</button>
    </div>
  );

  const busy = voting || closed;
  const recordedLine = !closed && (
    <p className={short ? styles.recordedShort : styles.recorded}>{t('mechanisms.problem.recorded', 'Recorded under your account. Anyone who can read this issue can look it up. You can undo it.')}</p>
  );
  return (
    <div className={short ? styles.containerShort : styles.container}>
      <div>
        {!answerInBox && <h3 className={styles.heading}>{short ? msgText(t, tn, SHORT.matterHeading()) : t('mechanisms.problem.heading', 'Is this a shared problem?')}</h3>}
        {closed && <p className={styles.closed}>{t('pathway.problem.closed', 'This step is closed. You can still read it.')}</p>}
        <p role="status" className={voting || unsent ? styles.sending : undefined}>
          {voting
            ? t('pathway.problem.sending', 'Sending your answer. Keep this page open.')
            : unsent && t('pathway.problem.unsent', 'Your answer is not saved: the page closed while it was being sent. Please answer again.')}
        </p>
        {/* While an answer is on its way the buttons are aria-disabled, not
            disabled: a disabled button drops keyboard focus to the page.
            handleVote ignores presses until the answer is in. On the issue
            page the box holds them (`answerInBox`). */}
        {!answerInBox && (
          <>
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
                <span>{short ? msgText(t, tn, SHORT.matterYes()) : t('mechanisms.problem.second', 'Second it')}</span>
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
          </>
        )}
        {/* Said where the answer is given. On the issue page the box above says it ("Others see your
            name. You can undo it."), so it is not said twice (26 Dec 2026). A short issue says it below. */}
        {!short && !answerInBox && recordedLine}

        <div className={short ? undefined : styles.thresholdSection}>
          {secondedLine && <p className={styles.seconded}>{secondedLine}</p>}
          {/* Without the box the button has the number on it. */}
          {short && answerInBox && notForMe > 0 && (
            <p className={styles.seconded}>{t('council.p.page.notForMe', 'Not for me: {n}', { n: notForMe })}</p>
          )}
          {/* A short issue's box has just said how many agree and how many it needs: not again here. */}
          {short && answerInBox && !closed && members > 0 ? null : short && needed === 0 ? (
            // Nobody to count (a community of one, or no list yet): a sentence and no bar.
            ruleLine && <p className={styles.rule}>{ruleLine}</p>
          ) : (
            <>
              <ProgressBar
                value={Math.min(counted, needed)}
                max={needed}
                label={ruleLine}
                variant={thresholdMet ? 'success' : 'primary'}
                size="md"
              />
              {/* The bar's accessible name already says it; with the box above, so does the box's count. */}
              {!(answerInBox && members > 0) && <p className={styles.rule} aria-hidden>{ruleLine}</p>}
            </>
          )}
        </div>
        {/* A short issue's causes come next on the page: who agreed and the rule first, the note after them. */}
        {short && recordedLine}

        {myVote && !closed && !answerInBox && (
          <p className={styles.yourVote}>
            {short && myVote === 'up' ? msgText(t, tn, SHORT.matterYouUp()) : (
              <>
                {myVote === 'up'
                  ? t('mechanisms.problem.youSeconded', 'You seconded this')
                  : t('mechanisms.problem.youDeclined', 'You marked this “not for me”')}{'. '}
                {t('pathway.problem.undo', 'Tap again to undo.')}
              </>
            )}
          </p>
        )}
        {/* A step that needs other people: the person who seconded it can ask them, from their own phone. */}
        {askOthers && myVote === 'up' && !closed && members > 0 && !thresholdMet && (
          <div className={styles.askOthers}>{askOthers(needed - counted)}</div>
        )}
      </div>
    </div>
  );
};

export default ProblemVoteFlow;
