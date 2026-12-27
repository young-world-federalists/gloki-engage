import { dayOf } from '../../services/pathway/pledges';

/** The last day a date field takes: without it a browser lets a year have six digits. */
export const FIELD_DAY_MAX = '2999-12-31';

/** The next calendar day, from local parts at noon: a day is not always 24 hours. */
export function dayAfter(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayOf(new Date(y, m - 1, d + 1, 12).getTime());
}
