// A closing time so far off that it may be a slip (a year mistyped): it can only
// move later once it is set, so the forms ask before they take it. Pure.
const DAY_MS = 24 * 60 * 60 * 1000;
/** Later than this many days from now, a form asks whether the closing time is meant. */
export const FAR_CLOSE_DAYS = 90;

/** How many days off a closing time is, when that is far enough to ask about it; null when it is not. */
export function farCloseDays(closesAt: string | null | undefined, now: number): number | null {
  const at = closesAt ? Date.parse(closesAt) : Number.NaN;
  return at - now > FAR_CLOSE_DAYS * DAY_MS ? Math.round((at - now) / DAY_MS) : null;
}
