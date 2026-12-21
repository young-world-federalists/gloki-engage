import type { TFunction } from '../../../i18n';

/** A moment: milliseconds since 1970, or an ISO 8601 string. */
export type Moment = number | string;

/** Milliseconds since 1970; NaN when it cannot be read. */
export const msOf = (time: Moment): number => (typeof time === 'number' ? time : Date.parse(time));

// Browsers name a zone by its letters (EAT, CEST) only in the languages of the
// places that use them, and write GMT+3 elsewhere. The first with letters wins.
const ZONE_LANGS = ['en-GB', 'en-US', 'en-KE', 'en-ZA', 'en-NG', 'en-IN', 'en-AU', 'en-NZ'];
const OFFSET_NAME = /^(GMT|UTC)\s?[+\-−]/;

function zoneName(date: Date, lang: string): string {
  const nameIn = (l: string) =>
    new Intl.DateTimeFormat(l, { timeZoneName: 'short' }).formatToParts(date).find((p) => p.type === 'timeZoneName')?.value ?? '';
  const own = nameIn(lang);
  if (own && !OFFSET_NAME.test(own)) return own;
  return ZONE_LANGS.map(nameIn).find((name) => name && !OFFSET_NAME.test(name)) ?? own;
}

/**
 * A moment in the person's own time zone, with the zone's short name, for
 * example "Fri 28 May, 18:00 (EAT)". Empty when the moment cannot be read.
 */
export function whenText(time: Moment, lang: string): string {
  const date = new Date(msOf(time));
  if (Number.isNaN(date.getTime())) return '';
  const locale = lang === 'en' ? 'en-GB' : lang;
  const parts = new Intl.DateTimeFormat(locale, {
    weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}, ${part('hour')}:${part('minute')} (${zoneName(date, locale)})`;
}

/** "in 2 days 4 hours", "in 12 minutes", "any moment now" (under a minute, or past). */
export function untilText(t: TFunction, seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return t('pilot.shared.countdown.now', 'any moment now');
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  const days = d === 1 ? t('pilot.shared.countdown.day', '1 day') : t('pilot.shared.countdown.days', '{n} days', { n: d });
  const hours = h === 1 ? t('pilot.shared.countdown.hour', '1 hour') : t('pilot.shared.countdown.hours', '{n} hours', { n: h });
  const mins = m === 1 ? t('pilot.shared.countdown.minute', '1 minute') : t('pilot.shared.countdown.minutes', '{n} minutes', { n: m });
  // The two largest units; a zero is left out.
  const span = d > 0 ? (h > 0 ? `${days} ${hours}` : days) : h > 0 ? (m > 0 ? `${hours} ${mins}` : hours) : mins;
  return t('pilot.shared.countdown.in', 'in {span}', { span });
}
