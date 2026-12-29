// The timing rules of the lists of issues (home, Issues, a community's page), with
// no React, no store and no node, so Node's test runner checks them
// (issueReads.council.test.ts). The reads are in store/slices/communitiesSlice.ts.
//
// An issue is read from its starter's node. One node that hangs must not hold
// back the issues of the others, so a list waits PATIENCE_MS for each and goes on
// without the ones that did not answer, which the page then names as not loaded.
// An answer that comes later is still taken.
import type { Step } from '../types/pathway';
import { closingTime, resultDueAt, shownStage, votePlanFor } from './pathway/plan.ts';

/** How long a list waits for one issue. */
export const PATIENCE_MS = 10_000;

/** `work`'s answer if it comes within `ms`; else null, and `late` gets the answer when it comes. A failure in time is thrown, a later one dropped. */
export function orLater<T>(work: Promise<T>, late: (value: T) => void, ms: number = PATIENCE_MS): Promise<{ value: T } | null> {
  return new Promise((resolve, reject) => {
    let gone = false;
    const timer = setTimeout(() => {
      gone = true;
      resolve(null);
    }, ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        if (gone) late(value);
        else resolve({ value });
      },
      (err: unknown) => {
        clearTimeout(timer);
        if (!gone) reject(err);
      },
    );
  });
}

/** An open vote's closing time, as its plan says: the same for every reader. */
export interface VoteClose {
  at: string;
  /** The Result shows by itself at that time (pathway/plan.ts `resultIsOut`). */
  shows: boolean;
}

/** The step a list shows, and an open vote's closing time, from what one read of an issue brought. */
export function stageAndClose(
  stage: string,
  properties: Readonly<Record<string, string>>,
  now: number = Date.now(),
): { stage: string; close: VoteClose | null } {
  const shown = shownStage(stage, properties, now);
  if (shown !== 'vote') return { stage: shown, close: null };
  const read = votePlanFor(properties, shown as Step, now);
  const at = read.kind === 'plan' ? closingTime(read.plan) : null;
  return { stage: shown, close: at ? { at, shows: resultDueAt(properties, shown as Step, now) !== null } : null };
}

/** Orders open votes: the one that closes next first, then the ones without a time ahead. */
export function byClose(a: string | null | undefined, b: string | null | undefined, now: number): number {
  const time = (iso: string | null | undefined): number => {
    const at = iso ? Date.parse(iso) : NaN;
    return at > now ? at : Number.MAX_VALUE;
  };
  return time(a) - time(b);
}

/** When a new issue that has no dates yet is looked at again (its starter's app writes them a moment after the issue is listed). */
export const DATES_AFTER_MS: readonly number[] = [5_000, 10_000, 30_000];
const NEW_MS = 10 * 60_000;

/** How long to wait before looking for a new issue's dates again, or null: not new, or looked for often enough (`tries`). */
export function lookForDatesIn(createdAt: number | undefined, tries: number, now: number): number | null {
  if (!createdAt || Math.abs(now - createdAt) > NEW_MS) return null;
  return DATES_AFTER_MS[tries] ?? null;
}
