// The dates of an issue that is posted while its timetable is not saved yet
// (docs/SHORT_PATHWAY.md). Kept in this browser, per person and issue, from just
// before the first try until the dates are saved, given up on purpose, or no
// longer possible: a reload or a closed page then loses nothing, and the
// issue's page offers to save them again. Never sent anywhere but as the
// timetable itself (services/contracts/timetable.ts).
//
// Pure apart from the storage, which tests pass in (pendingTimetable.test.ts).
import { makeTimetable, parseTimetable, timetableValue, type Timetable } from './shortPath.ts';

/** The part of Storage this needs. */
export type PendingStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const keyOf = (person: string, issueId: string): string => `gloki.timetable.${person.toLowerCase()}.${issueId}`;

/** This browser's storage, or none (a browser that keeps nothing). */
function deviceStorage(): PendingStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function keepPendingTimetable(person: string, issueId: string, t: Timetable, storage: PendingStorage | null = deviceStorage()): void {
  try {
    storage?.setItem(keyOf(person, issueId), timetableValue(t));
  } catch {
    // Storage full or refused: the page still offers the retry while it is open.
  }
}

export function readPendingTimetable(person: string, issueId: string, storage: PendingStorage | null = deviceStorage()): Timetable | null {
  try {
    return parseTimetable(storage?.getItem(keyOf(person, issueId)));
  } catch {
    return null;
  }
}

export function forgetPendingTimetable(person: string, issueId: string, storage: PendingStorage | null = deviceStorage()): void {
  try {
    storage?.removeItem(keyOf(person, issueId));
  } catch {
    // Nothing kept, nothing to forget.
  }
}

/** What a later try saves: a fixed length counts from `now` (ms), so no part is cut short; picked dates stay as picked. */
export function pendingFrom(t: Timetable, now: number): Timetable {
  return t.kind === 'meetings' ? t : makeTimetable(t.kind, now);
}
