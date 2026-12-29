// When a list reads an issue's step again although no event told it to. A list reads each step once,
// and again on the issue's events. Two changes come without one:
// - a vote that closes at its kept time writes nothing, and the issue is at its Result from then on
//   (plan.ts `resultIsOut`);
// - a new issue is listed before its dates (`timetable`) are written, and people whose node does not
//   hold the issue get none of its events.
// What is asked, and when, follows from the issue and the clock alone: the same for every member,
// and never from anything the reader did in it.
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
  /** When its vote's result shows by itself (`resultDueAt`), null when it will not. */
  resultDue?: string | null;
}

/** Per reason to ask: how often it was asked, and when last (at 0 asks: when it was first seen). */
export type Tries = Map<string, { n: number; last: number }>;

export interface Reread {
  key: string;
  /** When to ask, ms since 1970; now or past: at once. */
  at: number;
}

/** Just after the close, as the issue page does (useIssueSnapshot). */
export const AFTER_CLOSE_MS = 1500;
/** A read after the close that failed is made again, this long after, three reads in all. */
export const CLOSE_RETRY_MS = 30_000;
const CLOSE_TRIES = 3;
/** A new issue is asked for again this long after the list first shows it, then each time this long after the last: about 5, 15 and 45 s. */
export const NEW_ISSUE_GAPS_MS: readonly number[] = [5_000, 10_000, 30_000];
/** An issue counts as new this long; either way, as a phone's clock may be off. */
export const NEW_ISSUE_MS = 10 * 60_000;

/** The next time to read this issue's step again, or null: nothing to wait for. */
export function nextReread(issue: ListedStep, tries: Tries, now: number): Reread | null {
  const { id, stage, resultDue } = issue;
  // Its first read is on its way.
  if (stage === undefined) return null;

  if (stage === 'vote') {
    // A move made on the issue's own page writes the stage alone: read once, for the closing time.
    if (resultDue === undefined) {
      const key = `${id} vote`;
      return tries.has(key) ? null : { key, at: now };
    }
    const due = resultDue ? Date.parse(resultDue) : NaN;
    if (Number.isNaN(due)) return null;
    const key = `${id} close ${resultDue}`;
    const asked = tries.get(key);
    if (!asked) return { key, at: due + AFTER_CLOSE_MS };
    return asked.n < CLOSE_TRIES ? { key, at: asked.last + CLOSE_RETRY_MS } : null;
  }

  const fresh = !!issue.createdAt && Math.abs(now - issue.createdAt) < NEW_ISSUE_MS;
  if (!fresh || issue.short || issue.round || (stage !== 'problem' && stage !== '_unknown')) return null;
  const key = `${id} new`;
  let asked = tries.get(key);
  if (!asked) tries.set(key, (asked = { n: 0, last: now }));
  const gap = NEW_ISSUE_GAPS_MS[asked.n];
  return gap === undefined ? null : { key, at: asked.last + gap };
}

/** Notes that the reread `key` names is being made now. */
export function noteReread(tries: Tries, key: string, now: number): void {
  tries.set(key, { n: (tries.get(key)?.n ?? 0) + 1, last: now });
}
