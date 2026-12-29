import React, { useCallback, useEffect, useState } from 'react';
import { Banner, Button } from '../shared';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { secretVoteLinkOf } from '../../services/secretVote';
import { countPoll, issuePoll, readSecretBallot, recountPoll, resultsAreOut, type SecretBallotState, type SecretPoll } from '../../services/contracts/secretBallot';
import type { Recount } from '../../services/ballot/tally';
import { voteNow } from '../../services/pathway/voteClock';
import type { MandateRecord } from '../../services/pathway/mandateRecord';
import { pathwayFormat } from '../../services/pathway/progressMessages';
import type { MandateState } from '../../hooks/useMandate';
import { countOffer, showsTotals, verdictOf } from './secretCountFacts';
import styles from './SecretCount.module.scss';

interface SecretCountProps {
  issueId: string;
  communityId: string;
  /** Where the result page stands: 'counting' (closed, not out), 'uncounted' (nothing opened in time), 'ready' (the result is shown). */
  state: MandateState;
  /** Reads the result again, after this device counted. */
  refresh: () => void;
  /** The result as the page shows it: the check is of these totals. */
  record?: MandateRecord | null;
}

/** While the ballots are being opened, looked at as often as the page looks for the result (useMandate). */
const AGAIN_MS = 20_000;

interface Reading {
  state: SecretBallotState;
  poll: SecretPoll;
}

/** The issue's secret vote. The same reads for every reader: none depends on whether, or how, they voted. */
async function readVote(serverUrl: string, publicKey: string, issueId: string, fresh = false): Promise<Reading | null> {
  const link = await secretVoteLinkOf(serverUrl, publicKey, issueId);
  if (typeof link === 'string') return null;
  const state = await readSecretBallot(link, fresh);
  const poll = issuePoll(state, issueId);
  return poll ? { state, poll } : null;
}

/** After the close, while the result is not out: any member can open the ballots when the boxes have not. */
const CountTheBallots: React.FC<{ issueId: string; refresh: () => void }> = ({ issueId, refresh }) => {
  const { t, tn, locale } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [vote, setVote] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');

  const look = useCallback(async (fresh = false) => {
    if (!serverUrl || !publicKey) return;
    try {
      setVote(await readVote(serverUrl, publicKey, issueId, fresh));
    } catch (err) {
      // What was read stays; the next look comes by itself.
      console.error('Failed to read the secret vote:', err);
    }
  }, [serverUrl, publicKey, issueId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a read, and its answer comes later
    void look();
    const again = window.setInterval(() => void look(), AGAIN_MS);
    return () => window.clearInterval(again);
  }, [look]);

  if (!vote) return null;
  const { poll } = vote;
  const { done, canCount } = countOffer(poll, voteNow() / 1000);
  // Before the boxes had their time, and once every ballot is counted (the page is about to show the result), there is nothing to add.
  if (done >= poll.cast || (!canCount && done === 0)) return null;

  const count = async () => {
    setBusy(true);
    setFailed('');
    try {
      const opened = await countPoll(vote.state.link, poll);
      if (opened === 0) setFailed(t('council.v.countNone', 'This device could not open any of the ballots that are left.'));
      await look(true);
      refresh();
    } catch (err) {
      console.error('Failed to count the ballots:', err);
      setFailed((err as { code?: unknown } | null)?.code === 'network'
        ? t('council.v.countNoKey', 'The key that opens the ballots comes from the ballot boxes, and this device could not get it. Try again later.')
        : t('mechanisms.secret.countFailed', 'The ballots could not be counted from here. Try again in a minute.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.stack}>
      <p className={styles.note}>
        {done > 0
          ? tn('mechanisms.secret.countingBody', done, {
            one: '{done} of {cast} ballots is counted. The others could not be opened yet. If that stays so, the result stands from {date}.',
            other: '{done} of {cast} ballots are counted. The others could not be opened yet. If that stays so, the result stands from {date}.',
          }, { done, cast: poll.cast, date: pathwayFormat(locale).time(new Date(poll.openingEndsAt * 1000).toISOString()) })
          : t('mechanisms.secret.closedLate', 'The ballot boxes have not counted yet. Any member can start the count.')}
      </p>
      {canCount && (
        <div>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => void count()}>
            {t('mechanisms.secret.count', 'Count the ballots')}
          </Button>
        </div>
      )}
      {failed && <Banner tone="error">{failed}</Banner>}
    </div>
  );
};

type Found = Recount | 'running' | 'failed' | 'nothing';

/** Under a result: the vote counted again on this device (secretBallot.ts, recountPoll), and what came out. */
const CountedAgain: React.FC<{ issueId: string; options: MandateRecord['options'] | null; refresh: () => void }> = ({ issueId, options, refresh }) => {
  const { t, tn } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [attempt, setAttempt] = useState(0);
  // The totals on the page, as text: a new reading of the same result asks nothing new.
  const shown = options ? JSON.stringify(options.map(({ id, hearts }) => ({ id, hearts }))) : '';
  const asked = `${issueId} ${attempt} ${shown}`;
  const [answer, setAnswer] = useState<{ asked: string; found: Found } | null>(null);
  const found: Found = answer?.asked === asked ? answer.found : 'running';

  useEffect(() => {
    if (!serverUrl || !publicKey) return undefined;
    let cancelled = false;
    const say = (value: Found) => { if (!cancelled) setAnswer({ asked, found: value }); };
    const onPage = shown ? (JSON.parse(shown) as { id: string; hearts: number }[]) : null;
    const fits = (vote: Reading) => !onPage || showsTotals(onPage, vote.poll);
    (async () => {
      let vote = await readVote(serverUrl, publicKey, issueId);
      // The page may hold an older reading than this one, or a node may have answered twice with two things.
      if (vote && !fits(vote)) vote = await readVote(serverUrl, publicKey, issueId, true);
      // A page that shows hearts for a vote that cannot be read, or is not out, is not confirmed.
      if (!vote || !resultsAreOut(vote.poll)) return say(onPage?.some((o) => o.hearts > 0) ? 'failed' : 'nothing');
      if (vote.poll.cast === 0 && fits(vote)) return say('nothing');
      const checked = await recountPoll(vote.state);
      if (fits(vote)) return say(checked);
      say({ agrees: false, ballots: checked.ballots });
      // If only the page was behind, reading it again puts it right.
      if (!cancelled) refresh();
    })().catch((err: unknown) => {
      console.error('Failed to count the vote again:', err);
      say('failed');
    });
    return () => { cancelled = true; };
    // `refresh` is the page's, and may be another function at each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked, shown, serverUrl, publicKey, issueId]);

  if (found === 'nothing') return null;
  if (found === 'running') return <p className={styles.note} role="status">{t('council.v.recountRunning', 'Counting the ballots again on this device…')}</p>;
  if (found === 'failed') {
    return (
      <div className={styles.stack}>
        <p className={styles.note} role="status">{t('council.v.recountFailed', 'This device could not count the ballots again, so it cannot confirm this result.')}</p>
        <div><Button size="sm" variant="secondary" onClick={() => setAttempt((n) => n + 1)}>{t('common.retry', 'Try again')}</Button></div>
      </div>
    );
  }
  const verdict = verdictOf(found);
  if (verdict === 'differs') {
    return (
      <Banner tone="error">
        {t('mechanisms.secret.recountDiffers', 'This device counted the ballots again and got a different result from the one shown here. Do not rely on it. Tell the organiser and the box stewards.')}
      </Banner>
    );
  }
  if (verdict === 'left') {
    return (
      <Banner tone="warning">
        {tn('council.v.recountLeft', found.left ?? 0, {
          one: '{n} ballot that this device can open was not opened in time. It is not in this result. The totals match the ballots that were opened.',
          other: '{n} ballots that this device can open were not opened in time. They are not in this result. The totals match the ballots that were opened.',
        })}
      </Banner>
    );
  }
  return (
    <p className={styles.note} role="status">
      {verdict === 'agrees'
        ? t('mechanisms.secret.recountAgrees', 'Counted again on this device: every ballot checks out and the totals match.')
        : tn('council.v.recountByHand', found.byHand ?? 0, {
          one: 'Counted again on this device. {n} ballot could only be opened by the person who cast it, so this device cannot see what it says. The totals fit all the others.',
          other: 'Counted again on this device. {n} ballots could only be opened by the people who cast them, so this device cannot see what they say. The totals fit all the others.',
        })}
    </p>
  );
};

/**
 * What a member can check or do about a closed secret vote's count, under its result: shown on the issue
 * page's Result and on the result's own page, and only for an issue that points to a secret ballot.
 */
const SecretCount: React.FC<SecretCountProps> = ({ issueId, state, refresh, record = null }) => {
  if (state === 'counting') return <CountTheBallots issueId={issueId} refresh={refresh} />;
  if (state === 'ready') return <CountedAgain issueId={issueId} options={record?.options ?? null} refresh={refresh} />;
  return null;
};

export default SecretCount;
