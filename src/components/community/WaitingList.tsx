import React, { useState } from 'react';
import clsx from 'clsx';
import { useAppSelector } from '../../store/hooks';
import { useT, useTn } from '../../i18n';
import { Banner, Button } from '../shared';
import { letInMany } from '../../services/contracts/glokiEngageCommunity';
import { errorKind, errorText, reportError } from '../../services/errorText';
import { refreshKnocks, useDoorKnocks } from '../../hooks/useDoorKnocks';
import { MAX_LET_IN, toggleTick } from '../../utils/waitingList';
import styles from './GettingIn.module.scss';
import { inTap } from '../../services/ibc';

interface WaitingListProps {
  communityId: string;
}

const NO_TICKS: ReadonlySet<string> = new Set();

/**
 * Who is waiting at this member's door for this community, on its member page.
 * The member ticks people one by one, at most MAX_LET_IN, and lets them in
 * with one approval on their node. Nobody is ticked for them and there is no
 * "select all": letting someone in cannot be undone, and the names are only
 * what people typed. Renders nothing while nobody waits.
 */
const WaitingList: React.FC<WaitingListProps> = ({ communityId }) => {
  const t = useT();
  const tn = useTn();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  const knocks = useDoorKnocks(me);
  const [ticked, setTicked] = useState(NO_TICKS);
  // Let in from here: gone from the list at once, before the door is read again.
  const [admitted, setAdmitted] = useState(NO_TICKS);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // The longest waiting first, so a new knock is added at the end and moves nobody under the member's finger.
  const waiting = knocks.filter((k) => k.community.toLowerCase() === communityId.toLowerCase() && !admitted.has(k.agent)).reverse();
  // A person who came in another way meanwhile is no longer ticked.
  const chosen = new Set(waiting.map((k) => k.agent).filter((agent) => ticked.has(agent)));
  const full = chosen.size >= MAX_LET_IN;

  if (waiting.length === 0 && !outcome) return null;

  const handleLetIn = async () => {
    const who = [...chosen];
    setBusy(true);
    setOutcome(null);
    try {
      await letInMany(communityId, who);
      setAdmitted((before) => new Set([...before, ...who]));
      setTicked(NO_TICKS);
      setOutcome({
        tone: 'success',
        text: tn('council.b.waiting.done', who.length, {
          one: '{n} person is let in. If their page is open, they join by themselves. If not, they open your link again.',
          other: '{n} people are let in. If their page is open, they join by themselves. If not, they open your link again.',
        }),
      });
    } catch (err) {
      reportError('WaitingList', err);
      const kind = errorKind(err);
      const error = errorText(err, t);
      // All or none: it is one transaction. Without an answer, nobody knows which.
      setOutcome({
        tone: 'error',
        text: kind === 'windowClosed'
          ? error
          : kind === 'declined' || kind === 'refused' || kind === 'clock'
            ? t('council.b.waiting.failed', 'Nobody was let in. {error}', { error })
            : t('council.b.waiting.unknown', 'We do not know if they were let in. {error}', { error }),
      });
    } finally {
      setBusy(false);
      void refreshKnocks();
    }
  };

  return (
    <section className={styles.block} aria-labelledby={waiting.length > 0 ? 'waitingTitle' : undefined}>
      {waiting.length > 0 && (
        <>
          <h2 id="waitingTitle" className={styles.title}>{t('council.b.waiting.title', 'Waiting to join ({w})', { w: waiting.length })}</h2>
          <p className={styles.help}>{t('council.b.waiting.body', 'These people pressed Join on your link. Let in only people you know.')}</p>
          <ul className={styles.list} role="list">
            {waiting.map((k) => {
              const on = chosen.has(k.agent);
              const off = busy || (full && !on);
              return (
                <li key={k.agent}>
                  <label className={clsx(styles.row, off && styles.rowOff)}>
                    <input
                      type="checkbox"
                      className={styles.box}
                      checked={on}
                      disabled={off}
                      onChange={() => {
                        setTicked(toggleTick(chosen, k.agent, MAX_LET_IN));
                        setOutcome(null);
                      }}
                    />
                    <span className={clsx(styles.name, !k.name && styles.noName)} dir="auto">
                      {k.name || t('council.b.waiting.noName', 'No name given')}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <div role="status">
            {full && <p className={styles.help}>{t('council.b.waiting.max', 'At most {max} at a time.', { max: MAX_LET_IN })}</p>}
          </div>
          <p id="waitingWarning" className={styles.help}>
            {t('council.b.waiting.warning', 'Each person can read everything here. Nobody can be removed. Names are what people typed.')}
          </p>
          <Button variant="primary" loading={busy} disabled={chosen.size === 0} aria-describedby="waitingWarning" onClick={() => void inTap(handleLetIn)}>
            {tn('council.b.waiting.cta', chosen.size, { zero: 'Let in the ones I ticked', one: 'Let in the {n} I ticked', other: 'Let in the {n} I ticked' })}
          </Button>
        </>
      )}
      {outcome && <Banner tone={outcome.tone} className={clsx(waiting.length > 0 && styles.outcome)}>{outcome.text}</Banner>}
    </section>
  );
};

export default WaitingList;
