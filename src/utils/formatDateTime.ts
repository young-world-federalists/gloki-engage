/** The app's English writes dates as the issue pages do: 26 Dec, 18:05. */
export const intlLocale = (locale: string): string => (locale === 'en' ? 'en-GB' : locale);

/**
 * Locale-aware absolute date+time, e.g. "6 Jul 2026, 09:30" (S22
 * consolidation of the identical copies in ChatTopic and ThreadedDiscussion).
 * For relative time ("2d ago") use formatTimeAgo instead.
 */
export function formatDateTime(ts: number, locale: string): string {
  return new Date(ts).toLocaleString(intlLocale(locale), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
