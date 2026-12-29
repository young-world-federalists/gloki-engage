import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../../i18n';
import { openBallots, research, type PollState } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { Banner, Button } from '../../shared';
import { Countdown, Section, errorCode, isUnsure } from '../shared';
import Fold from './Fold';
import { toStartOfPage } from '../shared/startOfPage';
import { methodName, organizerErrorText } from './words';
import { usePassed } from './usePassed';
import { whenBoth } from './whenBoth';
import styles from './organize.module.scss';

/** The boxes open the ballots by themselves about a minute after the close; after this long a person may help. */
const BOXES_NEED_MS = 3 * 60_000;
/** After this the ballots can no longer be opened (docs/PILOT_HOSTING.md). */
const OPENING_MS = 24 * 3600_000;
const SMALL_VOTE = 5;

/** Reads the ballots again when the organizer asks; never on a timer. */
const LookAgain: React.FC = () => {
  const { t } = useI18n();
  const { reload, reloadBallots } = useRound();
  const [busy, setBusy] = useState(false);
  const look = async () => {
    setBusy(true);
    await Promise.all([reload(), reloadBallots()]);
    setBusy(false);
  };
  return (
    <Button variant="secondary" loading={busy} onClick={() => void look()}>{t('pilot.organize.lookAgain', 'Look again')}</Button>
  );
};

/** The polls could not be read, or this device does not trust them. */
const NoReading: React.FC = () => {
  const { t } = useI18n();
  const { ballots } = useRound();
  return (
    <Banner tone="warning">
      <div className={styles.stack}>
        <p className={styles.plain}>
          {ballots?.status === 'unusable'
            ? t('pilot.organize.voting.unusable', 'This device cannot use the ballots of this round. Ask another member whether they can. If they cannot either, ask people to wait, and call the people who look after the ballot boxes.')
            : t('pilot.organize.voting.unread', 'The ballots have not been read yet.')}
        </p>
        <div className={styles.actions}><LookAgain /></div>
      </div>
    </Banner>
  );
};

const PollLine: React.FC<{ poll: PollState; roll: number }> = ({ poll, roll }) => {
  const { t } = useI18n();
  return (
    <li className={styles.row}>
      <span className={styles.rowMain}>
        <span className={styles.rowTitle}>{methodName(t, poll.kind)}</span>
        <span className={styles.note}>{poll.deciding ? t('pilot.organize.voting.decides', 'This one decides') : t('pilot.organize.voting.compares', 'For comparison')}</span>
      </span>
      <span className={styles.rowSide}>
        {poll.cast === null
          ? t('pilot.organize.voting.unknown', 'Not known')
          : t('pilot.organize.voting.cast', '{n} of {m}', { n: poll.cast, m: roll })}
      </span>
    </li>
  );
};

/** While voting is open. For the organizer. */
export const VotingOpen: React.FC = () => {
  const { t, locale } = useI18n();
  const { round, ballots, reloadBallots } = useRound();
  const polls = [ballots?.approval, ballots?.quadratic].filter((p): p is PollState => !!p).sort((a, b) => Number(b.deciding) - Number(a.deciding));
  const closesAt = polls[0]?.closesAt ?? Date.parse(round.settings.voteCloses);
  const few = polls.some((p) => p.deciding && p.cast !== null && p.cast < SMALL_VOTE);

  return (
    <Section title={t('pilot.organize.voting.title', 'Voting is open')}>
      <p className={styles.text}>
        <Countdown to={closesAt} prefix={t('pilot.organize.voting.closes', 'Voting closes')} onDone={() => void reloadBallots()} />.{' '}
        {t('pilot.organize.voting.closesAt', 'The time is {when}. It cannot be moved.', { when: whenBoth(t, closesAt, locale) })}
      </p>
      <p className={styles.note}>
        {t('pilot.organize.voting.sameHours', 'Ask members to vote within the same few hours. Ballots that come in together are harder to match to a person, also for the people who run the ballot boxes.')}
      </p>
      {polls.length > 0 ? (
        <Section level={3} title={t('pilot.organize.voting.in', 'Ballots in so far')}>
          <ul className={styles.list}>{polls.map((p) => <PollLine key={p.kind} poll={p} roll={ballots?.rollSize ?? 0} />)}</ul>
          <p className={styles.note}>{t('pilot.organize.voting.late', 'Ballots can arrive later, in groups, so this number can be behind. No name is attached to a ballot. Before the close, neither ballot box can open one alone. Only the two people who keep the boxes, acting together, could.')}</p>
          {few && (
            <p className={styles.note}>
              {t('pilot.organize.voting.few', 'With fewer than five ballots people can guess each other’s choices. Remind people to vote.')}
              {research.researchEnabled(round) && ` ${t('pilot.organize.voting.fewResearch', 'Talk to the researchers before the close if the number stays this low.')}`}
            </p>
          )}
          <div className={styles.actions}><LookAgain /></div>
        </Section>
      ) : <NoReading />}
      <Fold title={t('pilot.organize.voting.boxTitle', 'If a ballot box does not answer')}>
        <p className={styles.note}>{t('pilot.organize.voting.boxWait', 'Just after opening this is normal. Wait a minute and try again.')}</p>
        <p className={styles.note}>{t('pilot.organize.voting.boxDown', 'If one box stays silent, call the person who runs it at once. The vote page needs an answer from both boxes before it lets a person vote, and the closing time does not move. Ask people who voted already to open the vote page and see that their ballot was taken.')}</p>
        <p className={styles.note}>{t('pilot.organize.voting.boxDiffer', 'If the vote page says the boxes do not agree, stop. Ask people not to vote, and call both people who run the boxes.')}</p>
        <p className={styles.note}>{t('pilot.organize.voting.boxMore', 'The hosting guide for this round has the full steps, under “If something is down”.')}</p>
      </Fold>
    </Section>
  );
};

/** After the close, until both ballots are counted. For the organizer. */
export const Counting: React.FC = () => {
  const { t, locale } = useI18n();
  const { ref, round, ballots, reload, reloadBallots } = useRound();
  const closesAt = ballots?.approval?.closesAt ?? Date.parse(round.settings.voteCloses);
  const mayHelp = usePassed(closesAt + BOXES_NEED_MS);
  const tooLate = usePassed(closesAt + OPENING_MS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // Once the ballots are counted this step goes, and the next one takes its place at the top.
  const pressed = useRef(false);
  useEffect(() => () => { if (pressed.current) toStartOfPage(); }, []);

  const open = async () => {
    pressed.current = true;
    setBusy(true);
    setError(null);
    try {
      await openBallots(ref);
      await reload();
      await reloadBallots();
    } catch (err) {
      console.error('[Pilot] could not open the ballots', err);
      setError(err);
      pressed.current = false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t('pilot.organize.count.title', 'The count')}>
      <p className={styles.text}>{t('pilot.organize.count.closed', 'Voting closed {when}.', { when: whenBoth(t, closesAt, locale) })}</p>
      {!ballots || ballots.status === 'unusable' ? <NoReading /> : (
        <>
          <p className={styles.text}>
            {!mayHelp
              ? t('pilot.organize.count.wait', 'The boxes open the ballots by themselves, about a minute after the close. You can wait here and look again.')
              : t('pilot.organize.count.late', 'The ballots are not all opened yet. The boxes should have done it by now, so you can do it from here.')}
          </p>
          {mayHelp && (tooLate ? (
            <Banner tone="error">{t('pilot.organize.count.tooLate', 'More than 24 hours have passed since the close. Ballots that were not opened in that time stay closed. Talk to the people who look after the ballot boxes.')}</Banner>
          ) : (
            <Banner tone="warning">
              {t('pilot.organize.count.deadline', 'Do this today. Ballots can be opened until about {when}. After that they stay closed for good.', { when: whenBoth(t, closesAt + OPENING_MS, locale) })}
            </Banner>
          ))}
          {error !== null && (
            <Banner tone="error" title={organizerErrorText(t, error)}>
              {isUnsure(error) || ['other-account', 'clock'].includes(errorCode(error) ?? '') ? null : t('pilot.organize.count.failed', 'If it fails again, call both people who run the ballot boxes. Both are needed to open the ballots.')}
            </Banner>
          )}
          <div className={styles.actions}>
            {mayHelp && <Button loading={busy} onClick={() => void open()}>{t('pilot.organize.count.open', 'Open the ballots')}</Button>}
            <LookAgain />
          </div>
          {busy && <p className={styles.note} role="status">{t('pilot.organize.count.busy', 'Opening the ballots. Keep this page open.')}</p>}
        </>
      )}
    </Section>
  );
};
