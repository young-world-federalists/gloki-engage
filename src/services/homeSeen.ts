// What home showed a person the last time (council e4, recommendation 8): the
// step of each issue it listed, and when. Home compares it with what it lists
// now to answer "anything for me?": new issues, issues that moved on, results,
// and news posted on a result since then.
//
// Kept in this browser's localStorage, per person and data layer (the scope of
// services/lastSeen.ts), and never sent anywhere. Nothing here makes a request.
// Pure apart from the storage, which tests pass in (homeSeen.council.test.ts).
import type { Step } from '../types/pathway';
import type { SeenStorage } from './lastSeen';

export interface HomeSeen {
  /** When home last showed the lists (ISO). */
  at: string;
  /** Each listed issue's step then. */
  stages: Record<string, Step>;
}

/** What an issue page last showed of an issue (services/lastSeen.ts): the news there is not news on home. */
export interface OpenedIssue {
  stage: Step;
  at: string;
}

export type HomeNews =
  | { kind: 'new'; issueId: string }
  | { kind: 'moved'; issueId: string; to: Step }
  | { kind: 'note'; issueId: string; at: string; text: string };

const KEY = 'gloki.homeSeen';
/** The most issues kept; a home lists far fewer. */
const MAX_ISSUES = 500;
const STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
const isStep = (v: unknown): v is Step => typeof v === 'string' && (STEPS as readonly string[]).includes(v);
const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

const keyOf = (scope: string): string => `${KEY}.${scope}`;

/** The record of this person (`scope`, services/lastSeen.ts `seenScope`), or null. */
export function readHomeSeen(scope: string, storage: SeenStorage | null): HomeSeen | null {
  if (!storage || !scope) return null;
  try {
    const raw = JSON.parse(storage.getItem(keyOf(scope)) ?? 'null') as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const r = raw as Record<string, unknown>;
    if (!isTime(r.at) || !r.stages || typeof r.stages !== 'object' || Array.isArray(r.stages)) return null;
    const stages: Record<string, Step> = {};
    for (const [id, stage] of Object.entries(r.stages as Record<string, unknown>)) if (isStep(stage)) stages[id] = stage;
    return { at: r.at, stages };
  } catch {
    return null;
  }
}

/** Keeps what home shows now. A full storage keeps nothing, quietly. */
export function writeHomeSeen(scope: string, seen: HomeSeen, storage: SeenStorage | null): void {
  if (!storage || !scope || !isTime(seen.at)) return;
  const ids = Object.keys(seen.stages).slice(-MAX_ISSUES);
  const stages: Record<string, Step> = {};
  for (const id of ids) if (isStep(seen.stages[id])) stages[id] = seen.stages[id];
  try {
    storage.setItem(keyOf(scope), JSON.stringify({ at: seen.at, stages }));
  } catch {
    // Storage full or refused: the news is a convenience.
  }
}

const later = (a: Step, b: Step): boolean => STEPS.indexOf(a) > STEPS.indexOf(b);

/**
 * What changed among the issues listed now since `before`, newest issues first
 * (the order of `now`). Nothing on a first visit (no record): everything would be new.
 * An issue the person opened since, and saw at the step it has now, is left out.
 */
export function homeNews(
  before: HomeSeen | null,
  now: ReadonlyArray<{ issueId: string; stage: Step }>,
  opened: (issueId: string) => OpenedIssue | null,
): HomeNews[] {
  if (!before) return [];
  const since = Date.parse(before.at);
  const out: HomeNews[] = [];
  for (const { issueId, stage } of now) {
    const seen = opened(issueId);
    if (seen && seen.stage === stage && Date.parse(seen.at) > since) continue;
    const was = before.stages[issueId];
    if (!was) out.push({ kind: 'new', issueId });
    else if (later(stage, was)) out.push({ kind: 'moved', issueId, to: stage });
  }
  return out;
}

/**
 * The news notes posted on an issue since `before` (services/pathway/followUps.ts,
 * newest first), leaving out the reader's own and any the issue page showed them since.
 */
export function notesSince(
  before: HomeSeen | null,
  issueId: string,
  notes: ReadonlyArray<{ at: string; text: string; by: string }>,
  me: string,
  opened: OpenedIssue | null,
): HomeNews[] {
  if (!before) return [];
  const since = Date.parse(before.at);
  const readAt = opened ? Date.parse(opened.at) : Number.NEGATIVE_INFINITY;
  return notes
    .filter((n) => Date.parse(n.at) > since && Date.parse(n.at) > readAt && n.by.toLowerCase() !== me.toLowerCase())
    .map((n) => ({ kind: 'note' as const, issueId, at: n.at, text: n.text }));
}
