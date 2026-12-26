// What this device last saw of an issue (PLAN.md 5.2 W1-B, O2 2.4): its step,
// a few counts, and whether the reader could move it on. The issue box compares
// it with what it shows now for "Since you last looked: …" and for "{starter}
// added you as someone who can move this issue on."
//
// Kept in this browser's localStorage, per person, data layer and issue, and
// never sent anywhere: on a shared phone one person's catch-up is not shown to
// the next. Pure apart from the storage, which tests pass in (lastSeen.test.ts).
import type { Step } from '../types/pathway';

/** The browser storage a record needs. */
export type SeenStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface LastSeen {
  stage: Step;
  /** Counts as shown; null when they were not known. */
  causes: number | null;
  solutions: number | null;
  /** The reader could move the issue on. */
  mover: boolean;
  /** When it was seen (ISO). */
  at: string;
}

/** What changed since the record, for the box's top line. */
export interface CatchUp {
  /** The step it moved to, when it moved. */
  movedTo: Step | null;
  newCauses: number;
  newSolutions: number;
  /** The reader was made someone who can move it on, and has not been told yet. */
  addedAsMover: boolean;
}

const KEY = 'gloki.lastSeen';
/** The storage key of one person on one data layer (`scope`, see seenScope); the bare key without one. */
const keyOf = (scope: string): string => (scope ? `${KEY}.${scope}` : KEY);

/** Whose records: the data layer and the signed-in person's id. '' when nobody is signed in. */
export function seenScope(demo: boolean, publicKey: string | null | undefined): string {
  return publicKey ? `${demo ? 'demo' : 'real'}.${publicKey.toLowerCase()}` : '';
}
/** The most issues kept; the oldest go first. */
const MAX_ISSUES = 300;
const STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];

export function deviceStorage(): SeenStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const count = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

function recordOf(v: unknown): LastSeen | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (typeof r.stage !== 'string' || !(STEPS as readonly string[]).includes(r.stage)) return null;
  if (typeof r.at !== 'string' || Number.isNaN(Date.parse(r.at))) return null;
  return { stage: r.stage as Step, causes: count(r.causes), solutions: count(r.solutions), mover: r.mover === true, at: r.at };
}

function readAll(storage: SeenStorage | null, scope: string): Record<string, LastSeen> {
  if (!storage) return {};
  try {
    const raw = JSON.parse(storage.getItem(keyOf(scope)) ?? '{}') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, LastSeen> = {};
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
      const record = recordOf(v);
      if (record) out[id] = record;
    }
    return out;
  } catch {
    return {};
  }
}

/** The record of an issue, or null when this device has none. */
export function readLastSeen(issueId: string, storage: SeenStorage | null = deviceStorage(), scope = ''): LastSeen | null {
  return readAll(storage, scope)[issueId] ?? null;
}

/** Keeps what the reader sees of an issue now. A full storage keeps nothing, quietly. */
export function writeLastSeen(issueId: string, seen: LastSeen, storage: SeenStorage | null = deviceStorage(), scope = ''): void {
  if (!storage || !issueId) return;
  const clean = recordOf(seen);
  if (!clean) return;
  const all = readAll(storage, scope);
  delete all[issueId];
  all[issueId] = clean;
  const ids = Object.keys(all);
  for (const id of ids.slice(0, Math.max(0, ids.length - MAX_ISSUES))) delete all[id];
  try {
    storage.setItem(keyOf(scope), JSON.stringify(all));
  } catch {
    // Storage full or refused: the line is a convenience.
  }
}

const more = (now: number | null, before: number | null): number =>
  now !== null && before !== null && now > before ? now - before : 0;

/**
 * What changed since `before`, or null when there is nothing to say. With no
 * record (a first visit) only `addedAsMover` can be said. `isStarter`: the
 * reader started the issue, so nobody added them.
 */
export function catchUp(before: LastSeen | null, now: Omit<LastSeen, 'at'>, isStarter: boolean): CatchUp | null {
  const addedAsMover = now.mover && !isStarter && !before?.mover;
  if (!before) return addedAsMover ? { movedTo: null, newCauses: 0, newSolutions: 0, addedAsMover } : null;
  const movedTo = before.stage !== now.stage && STEPS.indexOf(now.stage) > STEPS.indexOf(before.stage) ? now.stage : null;
  const newCauses = more(now.causes, before.causes);
  const newSolutions = more(now.solutions, before.solutions);
  if (!movedTo && !newCauses && !newSolutions && !addedAsMover) return null;
  return { movedTo, newCauses, newSolutions, addedAsMover };
}
