import React from 'react';
import { CalendarPlus, Video } from 'lucide-react';
import { Button, useToast } from '../../shared';
import { Countdown, Section, whenText } from '../shared';
import { useI18n } from '../../../i18n';
import { useDemoLink } from '../../../hooks/useDemoMode';
import { useRound } from '../../../pages/pilot/RoundContext';
import { moments, paths, type Moment } from '../../../services/pilot';
import styles from './RoundHome.module.scss';

/** Hands a calendar file to the browser. */
function download(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some phones read the file only after the tap has ended.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const endOf = (m: Moment) => Date.parse(m.at) + (m.minutes ?? moments.MOMENT_MINUTES) * 60_000;

/** The calls still to come, each with its calendar file. Nothing when there are none. */
const LiveMoments: React.FC<{ now: number }> = ({ now }) => {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { ref, round } = useRound();
  const demoLink = useDemoLink();
  const ahead = moments.momentsOf(round).filter((m) => endOf(m) > now);
  if (ahead.length === 0) return null;
  const phrases = moments.PHRASES[locale];

  const addToCalendar = (m: Moment) => {
    try {
      const page = paths.absoluteLink(demoLink(paths.roundPath(ref)), window.location.origin, import.meta.env.BASE_URL);
      const text = moments.icsFor(m, round, page, undefined, { phrases });
      if (!text) throw new Error('this moment has no usable time');
      download(text, `gloki-${m.key.replace(/[^\w-]+/g, '-')}.ics`);
      toast.show({ message: t('pilot.home.live.saved', 'Calendar file saved. Open it to add the date.'), tone: 'success' });
    } catch (error) {
      console.error('[Pilot] could not make the calendar file', error);
      toast.show({ message: t('pilot.home.live.failed', 'The calendar file could not be made. Please note the date yourself.'), tone: 'error' });
    }
  };

  return (
    <Section title={t('pilot.home.live.title', 'Meet the others live')}>
      <ul className={styles.rows}>
        {ahead.map((m) => {
          const title = moments.momentTitle(m.key, phrases);
          const link = moments.httpsLink(m.link);
          const running = Date.parse(m.at) <= now;
          return (
            <li key={`${m.key} ${m.at}`} className={styles.row}>
              <h3 className={styles.rowTitle}>{title}</h3>
              <p className={styles.rowMeta}>
                {whenText(m.at, locale)}
                {', '}
                {running ? <strong>{t('pilot.home.live.now', 'happening now')}</strong> : <Countdown to={m.at} />}
              </p>
              <div className={styles.rowActions}>
                {link && (
                  <a className={styles.call} href={link} target="_blank" rel="noopener noreferrer" aria-label={`${t('pilot.home.live.call', 'Join the call')}, ${title}`}>
                    <Video size={16} aria-hidden />
                    {t('pilot.home.live.call', 'Join the call')}
                  </a>
                )}
                {!running && (
                  <Button variant="ghost" className={styles.calendar} leftIcon={<CalendarPlus size={16} />} aria-label={`${t('pilot.home.live.calendar', 'Add to calendar')}, ${title}`} onClick={() => addToCalendar(m)}>
                    {t('pilot.home.live.calendar', 'Add to calendar')}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
};

export default LiveMoments;
