import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useAppSelector } from '../../../../store/hooks';
import { useI18n, useT } from '../../../../i18n';
import { Banner, Button, WhyFold } from '../../../shared';
import type { SecretVoteView } from '../../../../hooks/useSecretVote';
import { ballotBoxPages, countPoll, exportBallotKey, wentUncounted } from '../../../../services/contracts/secretBallot';
import BallotPaperElsewhere from './BallotPaperElsewhere';
import styles from './SecretVote.module.scss';
import { pathwayFormat } from '../../../../services/pathway/progressMessages';

interface SecretVoteNoticeProps {
  view: SecretVoteView;
  /** Called after this device changed something in its owner's name (counted). */
  onChanged: () => Promise<void> | void;
  /** Called after this device changed what it holds itself, or its owner's ballot paper (took a ballot key, a new paper). */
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
 * thing they can do about it: hand a kept ballot in, bring their ballot key
 * from another browser, or start the count once the ballots can be opened.
 */
const SecretVoteNotice: React.FC<SecretVoteNoticeProps> = ({ view, onChanged, onLocalChange, onSendAgain, sending }) => {
  const t = useT();
  const { locale, tn } = useI18n();
  const fmt = useMemo(() => pathwayFormat(locale), [locale]);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [copied, setCopied] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [myKey, setMyKey] = useState('');
  const [keyCopied, setKeyCopied] = useState(false);
  const { poll, phase, enrolment, mine, papers } = view;
  const showCode = !!mine && !mine.recorded && !mine.used && phase === 'open';

  useEffect(() => {
    if (!showCode) return;
    let cancelled = false;
    ballotBoxPages().then((p) => { if (!cancelled) setPages(p); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [showCode]);

  const when = (seconds: number): string => fmt.time(new Date(seconds * 1000).toISOString());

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

  const copyCode = async () => {
    if (!mine) return;
    await navigator.clipboard?.writeText(mine.code);
    setCopied(true);
  };

  const showKey = async (open: boolean) => {
    if (!open || myKey || !publicKey) return;
    setMyKey((await exportBallotKey(papers, publicKey, view.state.commitments)) ?? '');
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

  // The ballot key, for a member who wants to vote from another device than the one that holds their ballot paper.
  const keyOut = (
    <details className={styles.fold} onToggle={(e) => void showKey(e.currentTarget.open)}>
      <summary className={styles.foldSummary}>
        <span>{t('mechanisms.secret.keyOutToggle', 'Vote from another device')}</span>
        <ChevronDown size={16} className={styles.chev} aria-hidden />
      </summary>
      <div className={styles.foldBody}>
        <p className={styles.small}>
          {t('mechanisms.secret.keyOutBody', 'Your ballot paper for this community is kept in this browser. To vote from another device, copy this ballot key and enter it there, on this same page. Keep it to yourself: whoever has it can vote in your place.')}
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
          {t('pathway.vote.inBoxBody', 'No name is attached to it, and it stays sealed until voting closes. Results appear after {date}.', { date: when(poll.opensAt) })}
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
            {t('pathway.vote.heldShort', 'It goes in by {date} at the latest. This page will show it.', { date: when(mine.by) })}
            <WhyFold><p>{t('pathway.vote.heldWhy', 'The boxes put ballots in together, so the time a ballot arrives says nothing about who sent it.')}</p></WhyFold>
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
            ? t('mechanisms.secret.lostBody', 'A ballot box took it, but it does not show among the ballots recorded for this vote. Send it again, or hand it in yourself before {date}.', { date: when(poll.closesAt) })
            : t('mechanisms.secret.notSentBody', 'It is kept on this device. Send it from here, or hand it in yourself before {date}.', { date: when(poll.closesAt) })}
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
              ? tn('mechanisms.secret.countingBody', done, { one: '{done} of {cast} ballots is counted. The others could not be opened yet. If that stays so, the result stands from {date}.', other: '{done} of {cast} ballots are counted. The others could not be opened yet. If that stays so, the result stands from {date}.' }, { done, cast: poll.cast, date: when(poll.openingEndsAt) })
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
          {tn('mechanisms.secret.resultsBody', poll.counted, { one: '{counted} of {cast} ballots counted.', other: '{counted} of {cast} ballots counted.' }, { counted: poll.counted, cast: poll.cast })}
          {poll.spoiled > 0 && ` ${tn('mechanisms.secret.spoiled', poll.spoiled, { one: '{n} could not be opened and counts for nothing.', other: '{n} could not be opened and count for nothing.' })}`}
          {countButton}
        </Banner>
        {error}
      </div>
    );
  }

  // ── Voting: the member's place on this vote's roll ──
  // The roll was written when the vote was set up, and closed: everyone votes with the same list.
  if (enrolment === 'left-out') {
    return (
      <Banner tone="warning" title={t('mechanisms.secret.leftOutTitle', 'You are not on the voter list of this vote')}>
        {t('pathway.vote.leftOutShort', 'A secret vote set up from now on has you on its list, if you can vote in this community.')}
        <WhyFold><p>{t('pathway.vote.leftOutWhy', 'The list was made when the vote was set up, from the members who could vote and had a ballot paper then. Nobody can be added afterwards: that keeps every ballot secret.')}</p></WhyFold>
      </Banner>
    );
  }
  if (!poll.safe) {
    return (
      <Banner tone="error" title={t('mechanisms.secret.unsafeTitle', 'This vote cannot be trusted from here')}>
        {t('mechanisms.secret.unsafeBody', 'It names ballot boxes, closing times or a voter list this app does not accept, so the app will not make a ballot for it. Tell the organiser.')}
      </Banner>
    );
  }
  // A crowd to hide in: counted on this device, among the voters on the roll whose ballot papers the community itself lists.
  const { crowd } = view;
  if (crowd && crowd.peers < view.peersNeeded) {
    return (
      <Banner tone="error" title={t('mechanisms.secret.thinTitle', 'Too few members are on the voter list')}>
        {tn('pathway.vote.thinShort', crowd.peers, { one: 'Only {n} person can vote here, and a secret ballot needs {min}. This app will not make a ballot. Tell the organiser.', other: 'Only {n} people can vote here, and a secret ballot needs {min}. This app will not make a ballot. Tell the organiser.' }, { min: view.peersNeeded })}
        <WhyFold><p>{t('pathway.vote.thinWhy', 'This device counted the voters on the list who are members that may vote here with the ballot paper they hold now. Fewer than {min} cannot hide one ballot among the others, and the list cannot change once the vote is set up.', { min: view.peersNeeded })}</p></WhyFold>
      </Banner>
    );
  }
  // After the checks that stop every voter alike: a vote no ballot can be made for never points to a key to bring.
  if (enrolment === 'elsewhere') {
    return <BallotPaperElsewhere papers={papers} place={view.paper} roll={view.state.commitments} inVote onChanged={onLocalChange} />;
  }
  const strangers = !!crowd && crowd.strangers > 0;
  // A list that leaves most members out hides each voter among few: said before they vote, not refused, because members who came after the set-up are left out by design.
  const short = !!crowd && crowd.absent > crowd.peers;
  if (strangers || short) {
    return (
      <div className={styles.stack}>
        {strangers && (
          <Banner tone="warning" title={tn('mechanisms.secret.strangersTitle', crowd?.strangers ?? 0, { one: '{n} voter on the list is not a member this device knows', other: '{n} voters on the list are not members this device knows' })}>
            {t('pathway.vote.strangersShort', 'Your ballot stays secret, but they can vote too. Ask the organiser before you rely on the result.')}
            <WhyFold><p>{t('pathway.vote.strangersWhy', 'The organiser wrote the voter list. This device compared it with the ballot papers of the members who may vote here, and these do not match.')}</p></WhyFold>
          </Banner>
        )}
        {short && (
          <Banner tone="warning" title={t('mechanisms.secret.shortTitle', 'Most members who may vote are not on the voter list')}>
            {t('pathway.vote.shortShort', 'Only {n} of the {m} members who may vote here are on it. If you do not know why, ask the organiser before you vote.', { n: crowd?.peers ?? 0, m: crowd?.electorate ?? 0 })}
            <WhyFold><p>{t('pathway.vote.shortWhy', 'The fewer the voters, the easier it is to guess who voted for what. Members who joined or were verified after the vote was set up are left out, and that is as it should be.')}</p></WhyFold>
          </Banner>
        )}
        {keyOut}
      </div>
    );
  }
  return keyOut;
};

export default SecretVoteNotice;
