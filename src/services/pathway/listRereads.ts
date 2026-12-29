// When a list reads a new issue's step again although no event told it to. A new issue is listed before
// its dates (`timetable`) are written, and people whose node does not hold the issue get none of its
// events: read once, it would stay "step 1 of 5". (The other change without an event, a vote's kept
// closing time, is closeWatch.ts's.) What is asked, and when, follows from the issue and the clock
// alone: the same for every member, and never from anything the reader did in it.
//
// Pure but for `tries`, which the caller keeps (hooks/useListRereads.ts).
//   node --test src/services/pathway/listRereads.test.ts

/** An issue as a list holds it; a field that was not read is undefined. */
export interface ListedStep {
  id: string;
  /** When it was started, ms since 1970. */
  createdAt?: number;
  /** The stage as the list holds it, '_unknown' after a failed read. */
  stage?: string;
  short?: boolean;
  round?: boolean;
}

/** Per issue: how often it was asked for, and when last (at 0 asks: when it was first seen). */
export type Tries = Map<string, { n: number; last: number }>;

/** A new issue is asked for again this long after the list first shows it, then each time this long after the last: about 5, 15 and 45 s. */
export const NEW_ISSUE_GAPS_MS: readonly number[] = [5_000, 10_000, 30_000];
/** An issue counts as new this long; either way, as a phone's clock may be off. */
const NEW_ISSUE_MS = 10 * 60_000;

/** When to read this issue's step again, ms since 1970 (now or past: at once), or null: nothing to wait for. */
export function nextReread(issue: ListedStep, tries: Tries, now: number): number | null {
  const { id, stage } = issue;
  // No stage: its first read is on its way.
  const fresh = !!issue.createdAt && Math.abs(now - issue.createdAt) < NEW_ISSUE_MS;
  if (!fresh || issue.short || issue.round || (stage !== 'problem' && stage !== '_unknown')) return null;
  let asked = tries.get(id);
  if (!asked) tries.set(id, (asked = { n: 0, last: now }));
  const gap = NEW_ISSUE_GAPS_MS[asked.n];
  return gap === undefined ? null : asked.last + gap;
}

/** Notes that this issue is being read again now. */
export function noteReread(tries: Tries, id: string, now: number): void {
  tries.set(id, { n: (tries.get(id)?.n ?? 0) + 1, last: now });
}
