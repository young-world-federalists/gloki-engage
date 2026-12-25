import React from 'react';
import { CalendarPlus } from 'lucide-react';
import { Button } from '../shared';
import { useI18n } from '../../i18n';
import { usePast } from '../collaboration/flows/voting/QVFlow.plan';
import { closeEntryFor, closeIcs } from '../../services/calendar';
import styles from './AddToCalendar.module.scss';

interface AddToCalendarProps {
  issueId: string;
  /** ISO time the vote closes. Once it has passed, nothing shows. */
  closesAt: string;
  title: string;
  /** The issue's page. */
  link: string;
  /** null when not known: the entry then names nothing, as for a members-only community. */
  membersOnly: boolean | null;
}

/** Hands a calendar file to the browser. */
function download(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'gloki-vote.ics';
  document.body.append(a);
  a.click();
  a.remove();
  // Some phones read the file only after the tap has ended.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** An open vote's closing time as an entry for the reader's own calendar. The file is made here: nothing is asked of a node. */
const AddToCalendar: React.FC<AddToCalendarProps> = ({ issueId, closesAt, title, link, membersOnly }) => {
  const { t } = useI18n();
  const closed = usePast(closesAt);
  if (closed) return null;

  const add = () => {
    const appLink = `${window.location.origin}${import.meta.env.BASE_URL}`;
    const file = closeIcs(closeEntryFor({ issueId, closesAt, title, issueLink: link, appLink, membersOnly }, t));
    if (file) download(file);
  };

  return (
    <div className={styles.calendar}>
      <Button variant="secondary" size="lg" leftIcon={<CalendarPlus size={18} aria-hidden />} onClick={add}>
        {t('council.e.addToCalendar', 'Add to calendar')}
      </Button>
      <p className={styles.note}>
        {t('council.e.calendarNote', 'If the closing time is moved, this entry does not move. Add it again.')}
      </p>
    </div>
  );
};

export default AddToCalendar;
