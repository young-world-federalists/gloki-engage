// The starter's way back when an issue was posted and its dates were not saved
// (docs/SHORT_PATHWAY.md): the choice is kept in this browser
// (services/pathway/pendingTimetable.ts), and the issue's page offers to save it
// while the issue is at Problem and has no dates. Shows nothing to anyone else.
import React, { useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { addTimetable, TimetableRefused } from '../../services/contracts/timetable';
import { errorText } from '../../services/errorText';
import { forgetPendingTimetable, pendingFrom, readPendingTimetable } from '../../services/pathway/pendingTimetable';
import { pathwayFormat } from '../../services/pathway/progressMessages';
import { Banner, Button } from '../shared';
import styles from './PendingDates.module.scss';

interface PendingDatesProps {
  issueId: string;
  /** Dates can still be added: the issue is at Problem and has none. When false, what was kept is forgotten. */
  possible: boolean;
  /** The dates are saved (or could not be added any more): the page reads the issue again. */
  onChanged: () => Promise<void>;
}

const PendingDates: React.FC<PendingDatesProps> = ({ issueId, possible, onChanged }) => {
  const { t, locale } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const [pending, setPending] = useState(() => (publicKey ? readPendingTimetable(publicKey, issueId) : null));
  const [openedAt] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!possible && publicKey) forgetPendingTimetable(publicKey, issueId);
  }, [possible, publicKey, issueId]);

  if (!possible || !pending || !serverUrl || !publicKey) return null;

  const forget = () => {
    forgetPendingTimetable(publicKey, issueId);
    setPending(null);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await addTimetable(serverUrl, publicKey, issueId, pendingFrom(pending, Date.now()));
      forgetPendingTimetable(publicKey, issueId);
      // Read before the notice goes: the page then shows the three steps and their dates.
      await onChanged();
      setPending(null);
    } catch (err) {
      console.error('[PendingDates] The timetable was not saved:', err);
      if (err instanceof TimetableRefused && err.why === 'leftProblem') {
        setError(t('council.p.create.leftProblem', 'The issue has moved on, so dates can no longer be added.'));
        forgetPendingTimetable(publicKey, issueId);
        void onChanged();
      } else {
        setError(errorText(err, t));
      }
    } finally {
      setSaving(false);
    }
  };

  const format = pathwayFormat(locale);
  const dates = pendingFrom(pending, openedAt);
  return (
    <Banner tone="warning" title={t('council.p.create.unsavedTitle', 'Your issue is posted, but its dates were not saved')}>
      <p className={styles.line}>
        {t('council.p.create.unsavedBody', 'Try again to save them. Without dates, the issue has five steps and no timetable, and dates cannot be added after it leaves the Problem step.')}
      </p>
      <p className={styles.line}>
        {t('council.p.create.preview', 'Solutions from {a}. Vote from {b}. Vote closes {c}.', {
          a: format.time(dates.agreeBy),
          b: format.time(dates.solutionsUntil),
          c: format.time(dates.voteUntil),
        })}
      </p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <Button size="md" fullWidth loading={saving} onClick={() => void save()}>
          {t('council.p.create.retry', 'Save the dates')}
        </Button>
        <Button size="md" fullWidth variant="secondary" disabled={saving} onClick={forget}>
          {t('council.p.create.without', 'Go on without dates')}
        </Button>
      </div>
    </Banner>
  );
};

export default PendingDates;
