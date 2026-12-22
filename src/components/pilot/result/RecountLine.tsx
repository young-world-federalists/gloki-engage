import React from 'react';
import { CircleCheck } from 'lucide-react';
import { Banner, Button } from '../../shared';
import { useT } from '../../../i18n';
import { recount, type RoundRef } from '../../../services/pilot';
import { useLoad } from '../shared';
import { twoEachText } from './facts';
import styles from './Result.module.scss';

/** Counts the ballots again on the member's own device, once each time the result is opened, and says what came out. */
const RecountLine: React.FC<{ roundRef: RoundRef }> = ({ roundRef: ref }) => {
  const t = useT();
  const { data, loading, reload } = useLoad(() => recount(ref), [ref]);

  if (loading) {
    return (
      <p className={styles.status} role="status">
        <span className="loading-spinner-small" aria-hidden />
        {t('pilot.result.recount.running', 'Counting again on this device…')}
      </p>
    );
  }
  if (data?.state === 'matches') {
    return (
      <p className={styles.status} role="status">
        <CircleCheck size={18} aria-hidden className={styles.statusIcon} />
        {/* Not "just now": the service keeps a finished check, so a later visit may show an earlier one. */}
        <span>{t('pilot.result.recount.matches', 'Counted again on this device: it matches. {n} ballots, both kinds together.', { n: data.ballots ?? 0 })} {twoEachText(t)}</span>
      </p>
    );
  }
  if (data?.state === 'differs') {
    return (
      <Banner tone="error" title={t('pilot.result.recount.differs.title', 'This device counted something else')}>
        {t('pilot.result.recount.differs.body', 'The count made here does not match the totals shown. Do not share this result yet. Tell the organizer what you see.')}
      </Banner>
    );
  }
  if (data?.state === 'pending') {
    return <p className={styles.note}>{t('pilot.result.recount.pending', 'This device counts the ballots again once all of them are opened.')}</p>;
  }
  return (
    <div className={styles.actions}>
      <p className={styles.note}>{t('pilot.result.recount.unavailable', 'This device could not count the ballots again.')}</p>
      <Button variant="secondary" onClick={reload}>{t('pilot.shared.tryAgain', 'Try again')}</Button>
    </div>
  );
};

export default RecountLine;
