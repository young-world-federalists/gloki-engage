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
import { voteNow } from './pathway/voteClock.ts';

/** How long a list waits for one issue. */
const PATIENCE_MS = 10_000;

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

/**
 * Reads one thing at a time per key. Asked while a read is out, it reads once more after that one
 * ends, and everyone who asks meanwhile gets that second answer: what they ask about may have
 * changed since the first read began. So answers come in the order they were asked for, and a
 * burst of events makes two reads at most.
 */
export function oneAtATime<T>(): (key: string, read: () => Promise<T>) => Promise<T> {
  const lines = new Map<string, { now: Promise<T>; next: Promise<T> | null }>();
  return (key, read) => {
    const start = (work: Promise<T>): Promise<T> => {
      const line = { now: work, next: null };
      lines.set(key, line);
      const done = () => {
        if (lines.get(key) === line && !line.next) lines.delete(key);
      };
      work.then(done, done);
      return work;
    };
    const line = lines.get(key);
    if (!line) return start(read());
    const again = () => start(read());
    line.next ??= line.now.then(again, again);
    return line.next;
  };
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
  now: number = voteNow(),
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
