import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useAppSelector } from '../../../../store/hooks';
import { useI18n, useT } from '../../../../i18n';
import { Banner, Button, WhyFold } from '../../../shared';
import type { SecretVoteView } from '../../../../hooks/useSecretVote';
import { LEDGER_GRACE_SECONDS, ballotBoxPages, ballotStanding, ballotsLost, countPoll, exportBallotKey, handInCodes, wentUncounted, type HandInCode } from '../../../../services/contracts/secretBallot';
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
  /** The ballot boxes that did not answer when the page last looked (useSecretVote, `boxesAway`). */
  away?: readonly string[];
}

/** How long after the ballots open a member is offered to start the count: the boxes normally do it first. */
const COUNT_GRACE_SECONDS = 120;

/**
 * Where the signed-in member stands in an issue's secret vote, and the one
 * thing they can do about it: hand a kept ballot in, bring their ballot key
 * from another browser, or start the count once the ballots can be opened.
 */
const NO_BOXES: readonly string[] = [];

const SecretVoteNotice: React.FC<SecretVoteNoticeProps> = ({ view, onChanged, onLocalChange, onSendAgain, sending, away = NO_BOXES }) => {
  const t = useT();
  const { locale, tn } = useI18n();
  const fmt = useMemo(() => pathwayFormat(locale), [locale]);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [copied, setCopied] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [codes, setCodes] = useState<HandInCode[]>([]);
  // How many ballots the boxes took and could not hand in, once voting has closed: asked alike by every reader.
  const [lost, setLost] = useState<number | null>(null);
  const [myKey, setMyKey] = useState('');
  const [keyCopied, setKeyCopied] = useState(false);
  const { poll, phase, enrolment, mine, papers } = view;
  const showCode = !!mine && !mine.recorded && !mine.used && phase === 'open';

  useEffect(() => {
    if (!showCode) return;
    let cancelled = false;
    ballotBoxPages().then((p) => { if (!cancelled) setPages(p); }).catch(() => undefined);
    if (publicKey) handInCodes(view.link, publicKey).then((c) => { if (!cancelled) setCodes(c); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [showCode, publicKey, view.link]);

  const closedPoll = phase !== 'open' ? `${view.link.contract}/${view.link.poll}` : '';
  useEffect(() => {
    if (!closedPoll) return undefined;
    let cancelled = false;
    ballotsLost(view.link, poll.cast).then((n) => { if (!cancelled) setLost(n); }).catch(() => undefined);
    return () => { cancelled = true; };
    // Asked once per closed poll, again when the result comes out and when the ballots on the ledger change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closedPoll, phase, poll.cast]);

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

  const copyCode = async (code: string) => {
    await navigator.clipboard?.writeText(code);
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

  // Ballot boxes by number, as the build lists them: "Ballot box 1".
  const boxNumber = (url: string): number => pages.indexOf(url) + 1;
  const awayHere = pages.filter((url) => away.includes(url));
  // While a box is away: the code a box that is up can open by itself (release test, 31 December 2026: the code
  // for the box that only carries a ballot was taken with "The box has your ballot" and never counted).
  const alone = awayHere.length > 0 ? codes.find((c) => c.opens && !away.includes(c.box) && pages.includes(c.box)) : undefined;
  const awayNames = awayHere.map((url) => t('mechanisms.secret.boxN', 'Ballot box {n}', { n: boxNumber(url) })).join(', ');

  // The ballot code and the boxes' own pages, for a member who hands a ballot in themselves.
  const byHand = mine && (
    <details className={styles.fold} open={!!alone || undefined}>
      <summary className={styles.foldSummary}>
        <span>{t('mechanisms.secret.byHandToggle', 'Hand it in yourself')}</span>
        <ChevronDown size={16} className={styles.chev} aria-hidden />
      </summary>
      <div className={styles.foldBody}>
        <p className={styles.small}>
          {alone
            ? t('mechanisms.secret.byHandAlone', '{box} can open this code and count it without the other box. Paste it into that box\'s page. The box will see where you connect from, unless you open its page in Tor Browser.', { box: t('mechanisms.secret.boxN', 'Ballot box {n}', { n: boxNumber(alone.box) }) })
            : t('mechanisms.secret.byHandBody', 'Copy this ballot code and paste it into the page of any ballot box. Open that page in Tor Browser if you do not want the box to see where you connect from.')}
        </p>
        <textarea
          className={styles.code}
          readOnly
          rows={4}
          value={alone ? alone.code : mine.code}
          aria-label={t('mechanisms.secret.codeLabel', 'Your ballot code')}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button variant="secondary" size="sm" onClick={() => void copyCode(alone ? alone.code : mine.code)}>
          {copied ? t('mechanisms.secret.copied', 'Copied') : t('mechanisms.secret.copy', 'Copy the code')}
        </Button>
        <ul className={styles.pages}>
          {pages.map((url, i) => ((alone ? url !== alone.box : mine.page && url !== mine.page) ? null : (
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
    const standing = ballotStanding(mine, view.readAt);
    // The boxes took it, and one of them is away now: it reaches the count only if that box is back in time. Said at once.
    if (standing === 'held' && awayHere.length > 0) {
      return (
        <div className={styles.stack}>
          <Banner tone="warning" title={t('mechanisms.secret.boxAwayTitle', 'Your ballot is waiting for a ballot box')}>
            {t('mechanisms.secret.boxAwayBody', '{boxes} is not answering. Your ballot needs both boxes to reach the count. If that box is not back before {date}, your ballot will not count.', { boxes: awayNames, date: when(poll.closesAt) })}
            {alone && ` ${t('mechanisms.secret.boxAwayByHand', 'To be sure, hand it in yourself at the box that is answering.')}`}
          </Banner>
          {byHand}
        </div>
      );
    }
    // A box said it took the ballot. It is "in the box" once this page finds it among the ballots cast, at its next look.
    if (standing === 'held') {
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
    const lostHere = standing === 'late';
    return (
      <div className={styles.stack}>
        <Banner
          tone="warning"
          title={lostHere
            ? t('mechanisms.secret.lostTitle', 'Your ballot has not arrived yet')
            : t('mechanisms.secret.notSentTitle', 'Your ballot is made but not handed in yet')}
        >
          {lostHere
            ? t('mechanisms.secret.lostBody', 'A ballot box took it, but it does not show among the ballots recorded for this vote. Send it again, or hand it in yourself before {date}.', { date: when(poll.closesAt) })
            : t('mechanisms.secret.notSentBody', 'It is kept on this device. Send it from here, or hand it in yourself before {date}.', { date: when(poll.closesAt) })}
          {awayHere.length > 0 && ` ${t('mechanisms.secret.boxAwayNow', '{boxes} is not answering right now.', { boxes: awayNames })}`}
          <div className={styles.below}>
            <Button size="sm" onClick={() => void onSendAgain()} loading={sending}>
              {lostHere ? t('mechanisms.secret.sendAgain', 'Send it again') : t('mechanisms.secret.sendNow', 'Send it now')}
            </Button>
          </div>
        </Banner>
        {byHand}
      </div>
    );
  }

  // Ballots the boxes took and could not hand in before the close, as the boxes report them: said under every
  // reader's result, since the totals leave them out. Null from boxes that do not report it.
  const lostLine = lost !== null && lost > 0 && (
    <Banner tone="warning" title={tn('mechanisms.secret.lostBallotsTitle', lost, { one: '{n} ballot did not reach the count', other: 'At least {n} ballots did not reach the count' })}>
      {t('mechanisms.secret.lostBallotsBody', 'The ballot boxes took them, but a ballot box was away when voting closed, so they could not be opened and counted. The totals leave them out.')}
    </Banner>
  );
  // This device's own ballot is not on the ledger: the count goes on without it. Known to this device alone.
  const mineMissing = !!mine && !mine.recorded && !mine.used && (
    <Banner tone="warning" title={t('mechanisms.secret.mineMissingTitle', 'Your ballot is not among those counted')}>
      {t('mechanisms.secret.mineMissingBody', 'It did not reach the ballot boxes, or a ballot box was away when voting closed. It cannot be counted now.')}
    </Banner>
  );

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
        <div className={styles.stack}>
          <Banner tone="warning" title={t('mechanisms.secret.closedTitle', 'Voting has closed')}>
            {t('mechanisms.secret.notCounted', 'The ballots were not counted in the time set for it, so this vote has no result.')}
          </Banner>
          {lostLine}
        </div>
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
          {lostLine}
          {error}
        </div>
      );
    }
    return (
      <div className={styles.stack}>
        {mineMissing}
        <Banner tone="success" title={t('mechanisms.secret.resultsTitle', 'The vote is counted')}>
          {tn('mechanisms.secret.resultsBody', poll.counted, { one: '{counted} of {cast} ballots counted.', other: '{counted} of {cast} ballots counted.' }, { counted: poll.counted, cast: poll.cast })}
          {poll.spoiled > 0 && ` ${tn('mechanisms.secret.spoiled', poll.spoiled, { one: '{n} could not be opened and counts for nothing.', other: '{n} could not be opened and count for nothing.' })}`}
          {countButton}
        </Banner>
        {lostLine}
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
