// When to read an issue again because its vote reaches its kept closing time. Nothing is written on
// the ledger at that moment, so no event comes: every screen that shows the issue has to look by
// itself, and to look again when that read fails. Pure; the timers are in hooks/useIssueSnapshot.ts
// (the issue's page) and hooks/useCloseWatch.ts (the lists). The same for every reader, whether or
// not they voted.
//   npm run test:pathway

/** How long after the closing time the read is made. */
export const CLOSE_MARGIN_MS = 1500;
/** The longest wait one timer can hold (about 24 days); a longer one is set again after it. */
export const LONGEST_WAIT_MS = 2 ** 31 - 1;
/** The time between two tries when the read at the close did not work. */
export const CLOSE_RETRY_MS = 60_000;

/** Whether the read for this closing time is due. A time that cannot be read never is. */
export const closeIsDue = (closesAt: string, now: number): boolean => now >= Date.parse(closesAt) + CLOSE_MARGIN_MS;

/**
 * How long until the next read, for issues still shown at the Vote with these closing times: at once
 * when one has passed and was not asked for yet, else after `CLOSE_RETRY_MS` (`tried`), or at the next
 * close when that comes first. Null when there is none to wait for. A wait may end before anything is
 * due (`LONGEST_WAIT_MS`): then ask here again.
 */
export function closeWait(closes: readonly string[], now: number, tried: boolean): number | null {
  const waits = closes
    .filter((at) => Number.isFinite(Date.parse(at)))
    .map((at) => (closeIsDue(at, now) ? (tried ? CLOSE_RETRY_MS : 0) : Date.parse(at) + CLOSE_MARGIN_MS - now));
  return waits.length === 0 ? null : Math.min(LONGEST_WAIT_MS, ...waits);
}
