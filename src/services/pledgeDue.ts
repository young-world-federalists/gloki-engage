// The day the reader's next pledge update is due, per issue. The result page works
// it out from the comments it has read and keeps it here; home shows it from here,
// so home asks no node for the discussion of every result (the price: on another
// device it shows once the result has been opened there).
//
// Kept in this browser's localStorage, per person and data layer (the scope of
// services/lastSeen.ts), and never sent anywhere. Nothing here makes a request.
// Pure apart from the storage, which tests pass in (pledgeDue.council.test.ts).
import type { SeenStorage } from './lastSeen';

export interface PledgeDue {
  issueId: string;
  communityId: string;
  /** A calendar day, 'YYYY-MM-DD'. */
  due: string;
}

const KEY = 'gloki.pledgeDue';
/** The most issues kept; the soonest due stay. */
const MAX_ENTRIES = 50;

const keyOf = (scope: string): string => `${KEY}.${scope}`;
const isId = (v: unknown): v is string => typeof v === 'string' && v !== '';
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Soonest first, one per issue (the soonest of its days), at most MAX_ENTRIES. */
function tidy(entries: PledgeDue[]): PledgeDue[] {
  const seen = new Set<string>();
  return [...entries]
    .sort((a, b) => a.due.localeCompare(b.due))
    .filter((e) => !seen.has(e.issueId) && !!seen.add(e.issueId))
    .slice(0, MAX_ENTRIES);
}

/** This person's days (`scope`, services/lastSeen.ts `seenScope`), soonest first. */
export function readPledgeDues(scope: string, storage: SeenStorage | null): PledgeDue[] {
  if (!storage || !scope) return [];
  try {
    const raw = JSON.parse(storage.getItem(keyOf(scope)) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    const entries: PledgeDue[] = [];
    for (const item of raw) {
      const r = (item ?? {}) as Record<string, unknown>;
      if (isId(r.issueId) && isId(r.communityId) && isDay(r.due)) {
        entries.push({ issueId: r.issueId, communityId: r.communityId, due: r.due });
      }
    }
    return tidy(entries);
  } catch {
    return [];
  }
}

/** Keeps the issue's next due day; `due` null removes it. A full storage keeps nothing, quietly. */
export function keepPledgeDue(
  scope: string,
  entry: { issueId: string; communityId: string; due: string | null },
  storage: SeenStorage | null,
): void {
  if (!storage || !scope || !isId(entry.issueId)) return;
  const others = readPledgeDues(scope, storage).filter((e) => e.issueId !== entry.issueId);
  const kept = isId(entry.communityId) && isDay(entry.due)
    ? [...others, { issueId: entry.issueId, communityId: entry.communityId, due: entry.due }]
    : others;
  try {
    storage.setItem(keyOf(scope), JSON.stringify(tidy(kept)));
  } catch {
    // Storage full or refused: the reminder is a convenience.
  }
}
