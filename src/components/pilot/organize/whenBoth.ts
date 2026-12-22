import type { TFunction } from '../../../i18n';
import { whenText } from '../shared';

/**
 * A moment in the organizer's own time and in UTC: the closing time is read
 * aloud in both before voting opens (docs/PILOT_HOSTING.md, "Vote week").
 */
export function whenBoth(t: TFunction, time: number | string, lang: string): string {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '';
  const local = whenText(time, lang);
  if (date.getTimezoneOffset() === 0) return local;
  const locale = lang === 'en' ? 'en-GB' : lang;
  const inUtc = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(date);
  const clock = inUtc({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  // The day is said again only where it is another one.
  const utc = date.getUTCDate() === date.getDate() ? clock : `${inUtc({ weekday: 'short', day: 'numeric' })}, ${clock}`;
  return t('pilot.organize.whenBoth', '{local}, that is {utc} UTC', { local, utc });
}
