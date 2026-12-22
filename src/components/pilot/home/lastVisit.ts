import type { RoundRef } from '../../../services/pilot';

// What this device saw on its last visit to a round: three counts, the
// co-signatures on this person's drafts and the newest comment's number. One entry per layer, person and round. A blocked storage means the
// page simply says nothing about changes.

/** What other people have added; null when it could not be read. */
export interface Counts {
  drafts: number | null;
  comments: number | null;
  members: number | null;
  /** The co-signatures on this person's drafts (news.ts), joined by a space; missing in an entry from before they were kept. */
  signatures?: string | null;
  /** The highest comment id. */
  heard?: number | null;
}

interface Stored {
  v: 1;
  /** When the page was last open, in milliseconds. */
  at: number;
  /** The counts at the end of the visit before this one; null on a first visit. */
  before: Counts | null;
  /** The counts as last seen. */
  last: Counts;
}

/** Coming back within this time is the same visit: opening a draft and returning does not hide what is new. */
const SAME_VISIT_MS = 30 * 60_000;

const NONE: Counts = { drafts: null, comments: null, members: null, signatures: null, heard: null };

const keyOf = (ref: RoundRef, person: string, demo: boolean) =>
  `gloki.pilot.home.seen.${demo ? 'demo' : 'real'}.${person}.${ref.community}.${ref.round}`.toLowerCase();

function read(key: string): Stored | null {
  try {
    const found = JSON.parse(localStorage.getItem(key) ?? 'null') as Stored | null;
    return found?.v === 1 && typeof found.at === 'number' && found.last ? found : null;
  } catch {
    return null;
  }
}

/** The counts to compare with on this visit; null on a first visit. */
export function countsBefore(ref: RoundRef, person: string, demo: boolean, now: number): Counts | null {
  const found = read(keyOf(ref, person, demo));
  if (!found) return null;
  return now - found.at > SAME_VISIT_MS ? found.last : found.before;
}

/** Keeps what is on the page now. A count that could not be read keeps its last value. */
export function keepCounts(ref: RoundRef, person: string, demo: boolean, before: Counts | null, seen: Counts): void {
  const key = keyOf(ref, person, demo);
  const last = read(key)?.last ?? NONE;
  const stored: Stored = {
    v: 1, at: Date.now(), before,
    last: {
      drafts: seen.drafts ?? last.drafts,
      comments: seen.comments ?? last.comments,
      members: seen.members ?? last.members,
      signatures: seen.signatures ?? last.signatures ?? null,
      heard: seen.heard ?? last.heard ?? null,
    },
  };
  try {
    localStorage.setItem(key, JSON.stringify(stored));
  } catch { /* the next visit has nothing to compare with */ }
}

/** How many were added; 0 when either count is missing. */
export const added = (before: number | null | undefined, now: number | null): number =>
  before == null || now === null ? 0 : Math.max(0, now - before);

const seenResultKey = (ref: RoundRef, person: string, demo: boolean) => `${keyOf(ref, person, demo)}.result`;

/** Whether this person went from the home page to the result before. */
export function hasSeenResult(ref: RoundRef, person: string, demo: boolean): boolean {
  try {
    return localStorage.getItem(seenResultKey(ref, person, demo)) === '1';
  } catch {
    return false;
  }
}

export function noteSeenResult(ref: RoundRef, person: string, demo: boolean): void {
  try {
    localStorage.setItem(seenResultKey(ref, person, demo), '1');
  } catch { /* the page offers the result again */ }
}
