import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { useDemoMode, withDemo } from '../../../hooks/useDemoMode';
import { useI18n, type Locale } from '../../../i18n';
import { moments, paths, type Moment } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { Button, SegmentedControl } from '../../shared';
import { publicLink } from '../result/publicLink';
import { CopyBox, Section, whenText } from '../shared';
import Fold from './Fold';
import styles from './organize.module.scss';

const LANGUAGES: { value: Locale; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'fr', label: 'Français' },
  { value: 'sw', label: 'Kiswahili' },
];

/** A deadline's place in a calendar, in minutes: it is a moment, not a call. */
const DEADLINE_MINUTES = 15;

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some phones read the file after the tap has ended.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** A ready message and a calendar file for each moment and deadline, in the language the organizer picks. */
const ReminderKit: React.FC = () => {
  const { t, locale } = useI18n();
  const { ref, round } = useRound();
  const demo = useDemoMode();
  const [language, setLanguage] = useState<Locale>(locale);
  const [openedAt] = useState(() => Date.now());

  const phrases = moments.PHRASES[language];
  const path = paths.roundPath(ref);
  const link = paths.absoluteLink(demo ? withDemo(path) : path, window.location.origin, import.meta.env.BASE_URL);
  const kit = moments.reminderKit(round, link, undefined, { phrases });
  const next = kit.find((m) => Date.parse(m.sendAt) > openedAt);
  // Once the result is public there is one more message, and it is the one to send now.
  const out = round.record && moments.resultMessage(round, publicLink(round.record, demo), undefined, { phrases });

  const momentFor = (key: string): Moment =>
    round.settings.moments.find((m) => m.key === key)
    ?? { key, at: key === 'joinBy' ? round.settings.joinBy : round.settings.voteCloses, minutes: DEADLINE_MINUTES };

  return (
    <Section title={t('pilot.organize.kit.title', 'Reminder kit')}>
      <p className={styles.note}>
        {t('pilot.organize.kit.what', 'The app sends no messages itself. Copy each of these into your group chat or an email at the time shown, and attach the calendar file.')}
      </p>
      <SegmentedControl
        fullWidth
        ariaLabel={t('pilot.organize.kit.language', 'Language of the messages')}
        value={language}
        onChange={setLanguage}
        options={LANGUAGES}
      />
      <div className={styles.stack}>
        {out && (
          <Fold title={out.title} open note={t('pilot.result.kit.now', 'Send it now, to the members and then to everyone else')}>
            <CopyBox text={out.text} label={out.title} shareTitle={out.title} />
          </Fold>
        )}
        {kit.map((message) => {
          const when = whenText(message.sendAt, locale);
          return (
            <Fold
              key={message.key}
              title={message.title}
              open={!out && message === next}
              note={Date.parse(message.sendAt) > openedAt
                ? t('pilot.organize.kit.send', 'Send around {when}', { when })
                : t('pilot.organize.kit.past', 'Was due {when}', { when })}
            >
              <CopyBox text={message.text} label={message.title} shareTitle={message.title} />
              <div className={styles.actions}>
                <Button
                  variant="secondary"
                  leftIcon={<Download size={16} />}
                  onClick={() => download(`${message.key.replace(/[^\w-]+/g, '-')}-${language}.ics`, moments.icsFor(momentFor(message.key), round, link, undefined, { phrases }))}
                >
                  {t('pilot.organize.kit.calendar', 'Calendar file')}
                </Button>
              </div>
            </Fold>
          );
        })}
      </div>
    </Section>
  );
};

export default ReminderKit;
