import React, { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useAppSelector } from '../../../../store/hooks';
import { useI18n, useT } from '../../../../i18n';
import { Banner, Button } from '../../../shared';
import type { SecretVoteView } from '../../../../hooks/useSecretVote';
import { ballotBoxPages, countPoll, enrol, importBallotKey } from '../../../../services/contracts/secretBallot';
import styles from './SecretVote.module.scss';

interface SecretVoteNoticeProps {
  view: SecretVoteView;
  /** Called after this device changed something (enrolled, counted, took a key). */
  onChanged: () => Promise<void> | void;
  /** Sends the kept ballot to the boxes again. */
  onSendAgain: () => Promise<void> | void;
  sending: boolean;
}

/** How long after the ballots open a member is offered to start the count: the boxes normally do it first. */
const COUNT_GRACE_SECONDS = 120;

/**
 * Where the signed-in member stands in an issue's secret vote, and the one
 * thing they can do about it: get a ballot paper, hand a kept ballot in, or
 * start the count once the ballots can be opened.
 */
const SecretVoteNotice: React.FC<SecretVoteNoticeProps> = ({ view, onChanged, onSendAgain, sending }) => {
  const t = useT();
  const { locale } = useI18n();
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [keyText, setKeyText] = useState('');
  const [keyRefused, setKeyRefused] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const { poll, phase, enrolment, mine, recorded, state } = view;
  const handedIn = !!mine && (mine.sent || recorded);
  const showCode = !!mine && !handedIn && phase === 'open';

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
      setFailed(failure);
    } finally {
      setBusy(false);
    }
  };

  const takeKey = async () => {
    if (!publicKey || !importBallotKey(publicKey, keyText)) {
      setKeyRefused(true);
      return;
    }
    setKeyRefused(false);
    setKeyText('');
    await onChanged();
  };

  const copyCode = async () => {
    if (!mine) return;
    await navigator.clipboard?.writeText(mine.code);
    setCopied(true);
  };

  const error = failed && <Banner tone="error">{failed}</Banner>;

  // ── A ballot made on this device ──
  if (mine && phase !== 'results') {
    if (handedIn) {
      return (
        <Banner tone="success" title={t('mechanisms.secret.inBoxTitle', 'Your ballot is in the box')}>
          {t('mechanisms.secret.inBoxBody', 'Nobody can read it before the vote closes, and nothing on it says it is yours. Results appear after {date}.', { date: when(poll.opensAt) })}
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
    return (
      <div className={styles.stack}>
        <Banner tone="warning" title={t('mechanisms.secret.notSentTitle', 'Your ballot is made but not handed in yet')}>
          {t('mechanisms.secret.notSentBody', 'It is kept on this device. Send it from here, or hand it in yourself before {date}.', { date: when(poll.closesAt) })}
          <div className={styles.below}>
            <Button size="sm" onClick={() => void onSendAgain()} loading={sending}>
              {t('mechanisms.secret.sendNow', 'Send it now')}
            </Button>
          </div>
        </Banner>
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
              {pages.map((url, i) => (
                <li key={url}>
                  <span className={styles.small}>{t('mechanisms.secret.boxN', 'Ballot box {n}', { n: i + 1 })}</span>
                  <code className={styles.url}>{url}</code>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </div>
    );
  }

  // ── After the close ──
  if (phase !== 'open') {
    const left = poll.cast - poll.counted - poll.spoiled;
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
    if (phase === 'closed') {
      return (
        <div className={styles.stack}>
          <Banner tone="info" title={t('mechanisms.secret.closedTitle', 'Voting has closed')}>
            {canCount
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
            {keyRefused && <p className={styles.refused}>{t('mechanisms.secret.keyRefused', 'That is not a ballot key.')}</p>}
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
  if (state.members.length < poll.minRoll) {
    return (
      <Banner tone="info" title={t('mechanisms.secret.waitingTitle', 'You have your ballot paper')}>
        {t('mechanisms.secret.waitingBody', 'Voting opens once {min} members have theirs, so that no ballot can be traced to the first few. So far: {n}.', { min: poll.minRoll, n: state.members.length })}
      </Banner>
    );
  }
  return null;
};

export default SecretVoteNotice;
