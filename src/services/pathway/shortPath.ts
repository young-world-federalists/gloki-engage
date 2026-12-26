// The short pathway (26 Dec 2026, docs/SHORT_PATHWAY.md): an issue that carries a
// `timetable` property shows three steps (Problem, Solutions, Vote) and then its
// result. The contract's five stages stay as they are: `discussion` and
// `proposals` both read as Solutions. An issue without the property keeps the
// five steps, their rules and their screens, for good.
//
// The property is written once, silently, by the starter's app when the issue is
// created (authors only: `set_property`), and again only to move a date later.
// Nothing here is enforced by the contract: these are the app's rules.
//
// Pure: no network, no storage, no clock (the time is passed in), nothing from
// the app's i18n, so Node's test runner reads it (npm run test:pathway).
import type { Step } from '../../types/pathway';

export const TIMETABLE_PROPERTY = 'timetable';

export type TimetableKind = 'two' | 'four' | 'meetings';

/** The dates a short issue runs by, as ISO times. */
export interface Timetable {
  v: 1;
  kind: TimetableKind;
  /** Agree that the problem matters, and name causes, until then. Solutions open at this time, not before. */
  agreeBy: string;
  /** Solutions can be added and backed until then; the vote starts at this time. */
  solutionsUntil: string;
  /** The vote closes at this time when it started on time. */
  voteUntil: string;
}

type Properties = Readonly<Record<string, unknown>> | null | undefined;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Days per part for the two fixed kinds: agree and causes, solutions, vote. */
export const TIMETABLE_DAYS: Readonly<Record<Exclude<TimetableKind, 'meetings'>, readonly [number, number, number]>> = {
  two: [3, 7, 5],
  four: [10, 10, 7],
};

const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** The timetable a property value holds, or null (none, or not one this app wrote). */
export function parseTimetable(raw: unknown): Timetable | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (!v || typeof v !== 'object' || v.v !== 1) return null;
    if (v.kind !== 'two' && v.kind !== 'four' && v.kind !== 'meetings') return null;
    if (!isTime(v.agreeBy) || !isTime(v.solutionsUntil) || !isTime(v.voteUntil)) return null;
    if (!(Date.parse(v.agreeBy) <= Date.parse(v.solutionsUntil) && Date.parse(v.solutionsUntil) <= Date.parse(v.voteUntil))) return null;
    return { v: 1, kind: v.kind, agreeBy: v.agreeBy, solutionsUntil: v.solutionsUntil, voteUntil: v.voteUntil };
  } catch {
    return null;
  }
}

/** The issue's timetable, or null: an issue without one keeps today's five steps. */
export function timetableOf(properties: Properties): Timetable | null {
  return parseTimetable(properties?.[TIMETABLE_PROPERTY]);
}

/** This issue follows the short pathway. */
export function isShortIssue(properties: Properties): boolean {
  return timetableOf(properties) !== null;
}

/** The property's value for a timetable. */
export function timetableValue(t: Timetable): string {
  return JSON.stringify({ v: 1, kind: t.kind, agreeBy: t.agreeBy, solutionsUntil: t.solutionsUntil, voteUntil: t.voteUntil });
}

/** The timetable of a fixed kind for an issue started at `now` (ms). */
export function makeTimetable(kind: Exclude<TimetableKind, 'meetings'>, now: number): Timetable {
  const [a, s, v] = TIMETABLE_DAYS[kind];
  const iso = (days: number) => new Date(now + days * DAY_MS).toISOString();
  return { v: 1, kind, agreeBy: iso(a), solutionsUntil: iso(a + s), voteUntil: iso(a + s + v) };
}

/** How long a vote of this timetable stays open, in ms: a late start keeps the full length. */
export function voteLengthMs(t: Timetable): number {
  if (t.kind !== 'meetings') return TIMETABLE_DAYS[t.kind][2] * DAY_MS;
  return Math.max(Date.parse(t.voteUntil) - Date.parse(t.solutionsUntil), DAY_MS);
}

/**
 * A date may move later, never earlier, and the three stay in order. Returns the
 * new timetable, or null when the change is refused.
 */
export function moveDate(t: Timetable, which: 'agreeBy' | 'solutionsUntil' | 'voteUntil', to: string): Timetable | null {
  if (!isTime(to) || Date.parse(to) < Date.parse(t[which])) return null;
  const next = { ...t, [which]: new Date(Date.parse(to)).toISOString() };
  // Later dates are pushed along by the same amount, so no part gets shorter.
  const by = Date.parse(next[which]) - Date.parse(t[which]);
  if (which === 'agreeBy') {
    next.solutionsUntil = new Date(Date.parse(t.solutionsUntil) + by).toISOString();
    next.voteUntil = new Date(Date.parse(t.voteUntil) + by).toISOString();
  } else if (which === 'solutionsUntil') {
    next.voteUntil = new Date(Date.parse(t.voteUntil) + by).toISOString();
  }
  return next;
}

/** The three steps a short issue shows, and its result. */
export type ShortStep = 'problem' | 'solutions' | 'vote' | 'result';

/** The step a short issue shows for the contract's stage. */
export function shortStepOf(stage: Step): ShortStep {
  if (stage === 'problem') return 'problem';
  if (stage === 'discussion' || stage === 'proposals') return 'solutions';
  return stage === 'vote' ? 'vote' : 'result';
}

/**
 * People besides the starter who must say the problem matters before a short
 * issue's solutions open: one in five members, at least two, never more than
 * everyone else.
 */
export function shortSecondsNeeded(members: number): number {
  if (!(members > 1)) return 1;
  return Math.max(1, Math.min(members - 1, Math.max(2, Math.ceil(members / 5))));
}
