// What home showed a person the last time (council e4, recommendation 8): the
// step of each issue it listed, and when. Home compares it with what it lists
// now to answer "anything for me?": new issues, issues that moved on, results,
// and news posted on a result since then.
//
// Kept in this browser's localStorage, per person and data layer (the scope of
// services/lastSeen.ts), and never sent anywhere. Nothing here makes a request.
// The record holds the visit before this one too (`before`): home goes on comparing
// with it until half an hour has passed since the last visit, so a reload keeps the news.
// Pure apart from the storage, which tests pass in (homeSeen.council.test.ts).
import type { Step } from '../types/pathway';
import type { SeenStorage } from './lastSeen';

export interface HomeSeen {
  /** When home last showed the lists (ISO). */
  at: string;
  /** Each listed issue's step then. */
  stages: Record<string, Step>;
}

/** What is stored: the last visit, and the earlier one it was compared with (none on a first visit). */
export interface HomeRecord extends HomeSeen {
  before?: HomeSeen;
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

function seenOf(raw: unknown): HomeSeen | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isTime(r.at) || !r.stages || typeof r.stages !== 'object' || Array.isArray(r.stages)) return null;
  const stages: Record<string, Step> = {};
  for (const [id, stage] of Object.entries(r.stages as Record<string, unknown>)) if (isStep(stage)) stages[id] = stage;
  return { at: r.at, stages };
}

/** The record of this person (`scope`, services/lastSeen.ts `seenScope`), or null. */
export function readHomeSeen(scope: string, storage: SeenStorage | null): HomeRecord | null {
  if (!storage || !scope) return null;
  try {
    const raw = JSON.parse(storage.getItem(keyOf(scope)) ?? 'null') as { before?: unknown } | null;
    const seen = seenOf(raw);
    const before = seen && seenOf(raw?.before);
    return before ? { ...seen, before } : seen;
  } catch {
    return null;
  }
}

/** A reload or a return within this time is the same visit. */
const SAME_VISIT_MS = 30 * 60_000;

/** What home compares with at `now`: the last visit, or the one before it (when there is one) while the last is under half an hour old. */
export function homeBaseline(record: HomeRecord | null, now: number): HomeSeen | null {
  if (!record) return null;
  const last: HomeSeen = { at: record.at, stages: record.stages };
  if (now - Date.parse(record.at) < SAME_VISIT_MS) return record.before ?? last;
  return last;
}

/** Keeps what home shows now. A full storage keeps nothing, quietly. */
export function writeHomeSeen(scope: string, seen: HomeRecord, storage: SeenStorage | null): void {
  if (!storage || !scope || !isTime(seen.at)) return;
  const kept = ({ at, stages }: HomeSeen): HomeSeen =>
    ({ at, stages: Object.fromEntries(Object.entries(stages).filter(([, stage]) => isStep(stage)).slice(-MAX_ISSUES)) });
  try {
    storage.setItem(keyOf(scope), JSON.stringify({ ...kept(seen), ...(seen.before ? { before: kept(seen.before) } : {}) }));
  } catch {
    // Storage full or refused: the news is a convenience.
  }
}

const later = (a: Step, b: Step): boolean => STEPS.indexOf(a) > STEPS.indexOf(b);

/**
 * What changed among the issues listed now since `before`, newest issues first
 * (the order of `now`). Nothing on a first visit (no record): everything would be new.
 * An issue the last visit did not list is new only when it was made since (`createdAt`, ms): an older one
 * comes from a community joined or shown again, or from a node that did not answer then.
 * An issue the person opened since, and saw at the step it has now, is left out.
 */
export function homeNews(
  before: HomeSeen | null,
  now: ReadonlyArray<{ issueId: string; stage: Step; createdAt?: number }>,
  opened: (issueId: string) => OpenedIssue | null,
): HomeNews[] {
  if (!before) return [];
  const since = Date.parse(before.at);
  const out: HomeNews[] = [];
  for (const { issueId, stage, createdAt } of now) {
    const seen = opened(issueId);
    if (seen && seen.stage === stage && Date.parse(seen.at) > since) continue;
    const was = before.stages[issueId];
    if (!was) {
      if (!createdAt || createdAt > since) out.push({ kind: 'new', issueId });
    } else if (later(stage, was)) out.push({ kind: 'moved', issueId, to: stage });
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

/**
 * Whether the two secret ballots of a pilot round may still be open, from its settings alone (the issue
 * property `pilot_round`): until its closing time, and for settings that cannot be read. The same for every member.
 */
export function roundMayBeOpen(settings: string, now: number): boolean {
  try {
    const closes = Date.parse(String((JSON.parse(settings) as { voteCloses?: unknown }).voteCloses));
    return !(closes <= now);
  } catch {
    return true;
  }
}

/**
 * What home knows of the lines of the issues that are not at their result. A line read earlier of an issue
 * home no longer reads (`probed`) counts as not read: the issue may have moved to a secret vote since.
 */
export function linesNow(
  active: readonly string[],
  probed: readonly string[],
  lines: Readonly<Record<string, { read: boolean; line: { secret: boolean } | null }>>,
): { read: boolean; secret: boolean }[] {
  return active.map((id) => ({ read: probed.includes(id) && !!lines[id]?.read, secret: !!lines[id]?.line?.secret }));
}

/**
 * Whether home may say "Nothing needs you now.": every list arrived (`complete`), nothing waits for the
 * reader, every issue not at its result was read, and no secret vote is on. Home cannot know whether the
 * reader voted in a secret vote, and must not: the line is withheld from everyone alike.
 */
export function nothingNeedsReader(
  { complete, waiting, active }: { complete: boolean; waiting: number; active: ReadonlyArray<{ read: boolean; secret: boolean }> },
): boolean {
  return complete && waiting === 0 && active.every((i) => i.read && !i.secret);
}
