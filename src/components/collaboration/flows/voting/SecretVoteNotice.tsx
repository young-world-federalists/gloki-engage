import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useAppSelector } from '../../../../store/hooks';
import { useI18n, useT } from '../../../../i18n';
import { Banner, Button } from '../../../shared';
import type { SecretVoteView } from '../../../../hooks/useSecretVote';
import { PAPERS_CLOSED, ballotBoxPages, countPoll, enrol, exportBallotKey, importBallotKey, wentUncounted } from '../../../../services/contracts/secretBallot';
import styles from './SecretVote.module.scss';

interface SecretVoteNoticeProps {
  view: SecretVoteView;
  /** Called after this device changed something in its owner's name (enrolled, counted). */
  onChanged: () => Promise<void> | void;
  /** Called after this device changed only what it holds itself (took a ballot key). */
  onLocalChange: () => Promise<void> | void;
  /** Sends the kept ballot to the boxes again. */
  onSendAgain: () => Promise<void> | void;
  sending: boolean;
}

/** How long after the ballots open a member is offered to start the count: the boxes normally do it first. */
const COUNT_GRACE_SECONDS = 120;
/** How long a ballot a box took may stay off the ledger before the member is told to send it again. */
const LEDGER_GRACE_SECONDS = 90;

/**
 * Where the signed-in member stands in an issue's secret vote, and the one
 * thing they can do about it: get a ballot paper, hand a kept ballot in, or
 * start the count once the ballots can be opened.
 */
const SecretVoteNotice: React.FC<SecretVoteNoticeProps> = ({ view, onChanged, onLocalChange, onSendAgain, sending }) => {
  const t = useT();
  const { locale } = useI18n();
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [tooLate, setTooLate] = useState(false);
  const [keyText, setKeyText] = useState('');
  const [keyRefused, setKeyRefused] = useState<'' | 'not-a-key' | 'wrong'>('');
  const [copied, setCopied] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [myKey, setMyKey] = useState('');
  const [keyCopied, setKeyCopied] = useState(false);
  const { poll, phase, enrolment, mine, state } = view;
  const showCode = !!mine && !mine.recorded && !mine.used && phase === 'open';

  useEffect(() => {
    if (!showCode) return;
    let cancelled = false;
    ballotBoxPages().then((p) => { if (!cancelled) setPages(p); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [showCode]);

  const when = (seconds: number): string =>
    new Date(seconds * 1000).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

  const run = async (work: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    setFailed('');
    try {
      await work();
      await onChanged();
    } catch (err) {
      console.error(failure, err);
      // The vote's own clock decides when ballot papers stop: it may have got there before this device's.
      if (err instanceof Error && err.name === PAPERS_CLOSED) setTooLate(true);
      else setFailed(failure);
    } finally {
      setBusy(false);
    }
  };

  const takeKey = async () => {
    if (!publicKey) return;
    // A key is only of use here, and only kept, when it is the one behind this member's ballot paper on this roll.
    const taken = await importBallotKey(state, publicKey, keyText);
    if (taken !== 'ok') {
      setKeyRefused(taken);
      return;
    }
    setKeyRefused('');
    setKeyText('');
    await onLocalChange();
  };

  const copyCode = async () => {
    if (!mine) return;
    await navigator.clipboard?.writeText(mine.code);
    setCopied(true);
  };

  const showKey = async (open: boolean) => {
    if (!open || myKey || !publicKey) return;
    setMyKey((await exportBallotKey(state, publicKey)) ?? '');
  };

  const copyKey = async () => {
    await navigator.clipboard?.writeText(myKey);
    setKeyCopied(true);
  };

  const error = failed && <Banner tone="error">{failed}</Banner>;

  // The ballot code and the boxes' own pages, for a member who hands a ballot in themselves.
  const byHand = mine && (
    <details className={styles.fold}>
      <summary className={styles.foldSummary}>
        <span>{t('mechanisms.secret.byHandToggle', 'Hand it in yourself')}</span>
        <ChevronDown size={16} className={styles.chev} aria-hidden />
      </summary>
      <div className={styles.foldBody}>
        <p className={styles.small}>
          {t('mechanisms.secret.byHandBody', 'Copy this ballot code and paste it into the page of any ballot box. Open that page in Tor Browser if you do not want the box to see where you connect from.')}
        </p>
        <textarea
          className={styles.code}
          readOnly
          rows={4}
          value={mine.code}
          aria-label={t('mechanisms.secret.codeLabel', 'Your ballot code')}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button variant="secondary" size="sm" onClick={() => void copyCode()}>
          {copied ? t('mechanisms.secret.copied', 'Copied') : t('mechanisms.secret.copy', 'Copy the code')}
        </Button>
        <ul className={styles.pages}>
          {pages.map((url, i) => (mine.page && url !== mine.page ? null : (
            <li key={url}>
              <span className={styles.small}>{t('mechanisms.secret.boxN', 'Ballot box {n}', { n: i + 1 })}</span>
              <code className={styles.url}>{url}</code>
            </li>
          )))}
        </ul>
      </div>
    </details>
  );

  // The ballot key, for a member who wants to vote from another device than the one they took their ballot paper on.
  const keyOut = (
    <details className={styles.fold} onToggle={(e) => void showKey(e.currentTarget.open)}>
      <summary className={styles.foldSummary}>
        <span>{t('mechanisms.secret.keyOutToggle', 'Vote from another device')}</span>
        <ChevronDown size={16} className={styles.chev} aria-hidden />
      </summary>
      <div className={styles.foldBody}>
        <p className={styles.small}>
          {t('mechanisms.secret.keyOutBody', 'Your ballot paper is kept in this browser. To vote from another device, copy this ballot key and enter it there, on this same page. Keep it to yourself: whoever has it can cast your ballot.')}
        </p>
        <textarea
          className={styles.code}
          readOnly
          rows={3}
          value={myKey}
          aria-label={t('mechanisms.secret.keyOutLabel', 'Your ballot key')}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button variant="secondary" size="sm" disabled={!myKey} onClick={() => void copyKey()}>
          {keyCopied ? t('mechanisms.secret.copied', 'Copied') : t('mechanisms.secret.keyOutCopy', 'Copy the key')}
        </Button>
      </div>
    </details>
  );

  // ── A ballot made on this device ──
  if (mine && phase !== 'results') {
    if (mine.recorded) {
      return (
        <Banner tone="success" title={t('mechanisms.secret.inBoxTitle', 'Your ballot is in the box')}>
          {t('mechanisms.secret.inBoxBody', 'Nobody can read it before the vote closes, and nothing on it says it is yours. Results appear after {date}.', { date: when(poll.opensAt) })}
        </Banner>
      );
    }
    if (mine.used) {
      return (
        <Banner tone="warning" title={t('mechanisms.secret.usedTitle', 'This ballot paper was already used')}>
          {t('mechanisms.secret.usedBody', 'A ballot was handed in with it from another device. That ballot counts. The one made here cannot.')}
        </Banner>
      );
    }
    if (phase === 'closed') {
      return (
        <Banner tone="warning" title={t('mechanisms.secret.missedTitle', 'Your ballot did not reach a ballot box in time')}>
          {t('mechanisms.secret.missedBody', 'The vote has closed, so it cannot be counted.')}
        </Banner>
      );
    }
    // A box said it took the ballot. It is "in the box" once this page finds it among the ballots cast, at its next look.
    if (mine.sentAt > 0 && view.readAt - Math.max(mine.sentAt, mine.by) < LEDGER_GRACE_SECONDS) {
      // The boxes hand ballots in together, at set times: the wait can be long, and it is the protection.
      if (mine.by - mine.sentAt > LEDGER_GRACE_SECONDS) {
        return (
          <Banner tone="info" title={t('mechanisms.secret.heldTitle', 'The ballot boxes are holding your ballot')}>
            {t('mechanisms.secret.heldBody', 'It goes into the box together with other ballots, so that the time it arrives says nothing about you. That will be by {date} at the latest, and this page will show it.', { date: when(mine.by) })}
          </Banner>
        );
      }
      return (
        <Banner tone="info" title={t('mechanisms.secret.sentTitle', 'A ballot box took your ballot')}>
          {t('mechanisms.secret.sentBody', 'This page checks within a minute that it has arrived.')}
        </Banner>
      );
    }
    const lost = mine.sentAt > 0;
    return (
      <div className={styles.stack}>
        <Banner
          tone="warning"
          title={lost
            ? t('mechanisms.secret.lostTitle', 'Your ballot has not arrived yet')
            : t('mechanisms.secret.notSentTitle', 'Your ballot is made but not handed in yet')}
        >
          {lost
            ? t('mechanisms.secret.lostBody', 'A ballot box took it, but it does not show among the ballots cast. Send it again, or hand it in yourself before {date}.', { date: when(poll.closesAt) })
            : t('mechanisms.secret.notSentBody', 'It is kept on this device. Send it from here, or hand it in yourself before {date}.', { date: when(poll.closesAt) })}
          {lost && mine.page && (
            <p className={styles.small}>
              {t('mechanisms.secret.againDirect', 'Sending again gives your ballot to each ballot box directly. A box can then see where you connect from together with the ballot.')}
            </p>
          )}
          <div className={styles.below}>
            <Button size="sm" onClick={() => void onSendAgain()} loading={sending}>
              {lost ? t('mechanisms.secret.sendAgain', 'Send it again') : t('mechanisms.secret.sendNow', 'Send it now')}
            </Button>
          </div>
        </Banner>
        {byHand}
      </div>
    );
  }

  // ── After the close ──
  if (phase !== 'open') {
    const done = poll.counted + poll.spoiled;
    const left = poll.cast - done;
    const now = view.readAt;
    const canCount = left > 0 && now >= poll.opensAt + COUNT_GRACE_SECONDS && now < poll.openingEndsAt;
    const countButton = canCount && (
      <div className={styles.below}>
      <Button
        size="sm"
        variant="secondary"
        loading={busy}
        onClick={() => void run(() => countPoll(view.link, poll), t('mechanisms.secret.countFailed', 'The ballots could not be counted from here. Try again in a minute.'))}
      >
        {t('mechanisms.secret.count', 'Count the ballots')}
      </Button>
      </div>
    );
    if (wentUncounted(poll, now)) {
      return (
        <Banner tone="warning" title={t('mechanisms.secret.closedTitle', 'Voting has closed')}>
          {t('mechanisms.secret.notCounted', 'The ballots were not counted in the time set for it, so this vote has no result.')}
        </Banner>
      );
    }
    if (phase === 'closed') {
      return (
        <div className={styles.stack}>
          <Banner tone="info" title={t('mechanisms.secret.closedTitle', 'Voting has closed')}>
            {done > 0
              // Some ballots are counted and others are not: the totals so far are not the result.
              ? t('mechanisms.secret.countingBody', '{done} of {cast} ballots are counted. The others could not be opened yet. If that stays so, the result stands from {date}.', { done, cast: poll.cast, date: when(poll.openingEndsAt) })
              : canCount
                ? t('mechanisms.secret.closedLate', 'The ballot boxes have not counted yet. Any member can start the count.')
                : t('mechanisms.secret.closedBody', 'The ballots can be opened from {date}. The ballot boxes then count them.', { date: when(poll.opensAt) })}
            {countButton}
          </Banner>
          {error}
        </div>
      );
    }
    return (
      <div className={styles.stack}>
        <Banner tone="success" title={t('mechanisms.secret.resultsTitle', 'The vote is counted')}>
          {t('mechanisms.secret.resultsBody', '{counted} of {cast} ballots counted.', { counted: poll.counted, cast: poll.cast })}
          {poll.spoiled > 0 && ` ${t('mechanisms.secret.spoiled', '{n} could not be opened and count for nothing.', { n: poll.spoiled })}`}
          {countButton}
        </Banner>
        {error}
      </div>
    );
  }

  // ── Before voting: the ballot paper ──
  // Ballot papers are given out until voting opens, and not after: everyone then votes with the same list of papers.
  if ((enrolment === 'not-admitted' || enrolment === 'admitted') && (tooLate || !view.papersOut)) {
    return (
      <Banner tone="warning" title={t('mechanisms.secret.papersClosedTitle', 'Ballot papers are no longer given out')}>
        {t('mechanisms.secret.papersClosedBody', 'Voting has opened. The members who took a ballot paper before that are voting now, and nobody can be added. This keeps every ballot secret.')}
      </Banner>
    );
  }
  if (enrolment === 'not-admitted') {
    return (
      <Banner tone="warning" title={t('mechanisms.secret.notListedTitle', 'You are not on the voter list yet')}>
        {t('mechanisms.secret.notListedBody', 'The organizer of this vote adds members to it. Ask them to add you.')}
      </Banner>
    );
  }
  if (enrolment === 'admitted') {
    return (
      <div className={styles.stack}>
        <div className={styles.card}>
          <p className={styles.cardTitle}>{t('mechanisms.secret.enrolTitle', 'This vote is secret')}</p>
          <p className={styles.cardText}>
            {t('mechanisms.secret.enrolBody', 'First get your ballot paper. Everyone can see that you took one, as at a polling station. Nobody can see what you then do with it.')}
          </p>
          <p className={styles.cardText}>
            {view.readAt < poll.votingOpensAt
              ? t('mechanisms.secret.enrolBy', 'Take it before {date}. Voting opens then, and no more ballot papers are given out.', { date: when(poll.votingOpensAt) })
              : t('mechanisms.secret.enrolSoon', 'Take it now. Voting opens as soon as {min} members have theirs, and no more are given out after that.', { min: poll.minRoll })}
          </p>
          <p className={styles.small}>
            {t('mechanisms.secret.enrolDevice', 'It is kept in this browser on this device, so vote from here.')}
          </p>
          <Button
            fullWidth
            loading={busy}
            onClick={() => void run(() => enrol(view.link), t('mechanisms.secret.enrolFailed', 'Your ballot paper could not be issued. Try again.'))}
          >
            {t('mechanisms.secret.enrol', 'Get my ballot paper')}
          </Button>
        </div>
        {error}
      </div>
    );
  }
  if (enrolment === 'elsewhere') {
    return (
      <div className={styles.stack}>
        <Banner tone="warning" title={t('mechanisms.secret.elsewhereTitle', 'Your ballot paper is in another browser')}>
          {t('mechanisms.secret.elsewhereBody', 'Vote from the device and browser where you took it, or bring its ballot key here.')}
        </Banner>
        <details className={styles.fold}>
          <summary className={styles.foldSummary}>
            <span>{t('mechanisms.secret.keyToggle', 'Bring my ballot key here')}</span>
            <ChevronDown size={16} className={styles.chev} aria-hidden />
          </summary>
          <div className={styles.foldBody}>
            <textarea
              className={styles.code}
              rows={3}
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              aria-label={t('mechanisms.secret.keyLabel', 'Ballot key from your other device')}
              placeholder="gloki-ballot-key-1."
            />
            {keyRefused === 'not-a-key' && <p className={styles.refused}>{t('mechanisms.secret.keyRefused', 'That is not a ballot key.')}</p>}
            {keyRefused === 'wrong' && <p className={styles.refused}>{t('mechanisms.secret.keyWrong', 'That key does not belong to your ballot paper for this vote.')}</p>}
            <Button variant="secondary" size="sm" disabled={!keyText.trim()} onClick={() => void takeKey()}>
              {t('mechanisms.secret.keyUse', 'Use this key')}
            </Button>
          </div>
        </details>
      </div>
    );
  }
  if (!poll.safe) {
    return (
      <Banner tone="error" title={t('mechanisms.secret.unsafeTitle', 'This vote cannot be trusted from here')}>
        {t('mechanisms.secret.unsafeBody', 'It names ballot boxes or closing times this app does not accept, so the app will not make a ballot for it. Tell the organizer.')}
      </Banner>
    );
  }
  // Voting waits for its time and for a crowd to hide in: the poll's own minimum, counted among the community's members this device knows.
  const crowd = Math.min(view.peers ?? state.members.length, state.members.length);
  if (!view.votingOpen) {
    return (
      <div className={styles.stack}>
        <Banner tone="info" title={t('mechanisms.secret.waitingTitle', 'You have your ballot paper')}>
          {view.readAt < poll.votingOpensAt
            ? t('mechanisms.secret.waitingUntil', 'Voting opens {date}. Come back then, on this device, to vote. {n} members have a ballot paper so far, and it takes {min}.', { date: when(poll.votingOpensAt), n: crowd, min: view.peersNeeded })
            : state.members.length < poll.minRoll
              ? t('mechanisms.secret.waitingBody', 'Voting opens once {min} members have theirs, so that no ballot can be traced to the first few. So far: {n}.', { min: view.peersNeeded, n: crowd })
              : t('mechanisms.secret.openingBody', 'Voting is opening. This takes a moment.')}
        </Banner>
        {keyOut}
      </div>
    );
  }
  // The list of ballot papers is final. If too few of them belong to members this device knows, no later paper can change that.
  if (view.peers !== null && view.peers < view.peersNeeded) {
    return (
      <Banner tone="error" title={t('mechanisms.secret.thinTitle', 'Too few members hold a ballot paper')}>
        {t('mechanisms.secret.thinBody', 'Only {n} of the ballot papers belong to members of this community who may vote, and it takes {min} to keep a ballot secret. No more are given out, so this app will not make a ballot here. Tell the organizer.', { n: crowd, min: view.peersNeeded })}
      </Banner>
    );
  }
  return keyOut;
};

export default SecretVoteNotice;
