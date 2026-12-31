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
import { VOTE_MIN_HOURS } from './decisions.ts';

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

const MINUTE_MS = 60 * 1000;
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
  // Later dates are pushed along by the same amount, and stay in order.
  const along = pushBy(Date.parse(t[which]), Date.parse(next[which]));
  const push = (iso: string, after: string) => new Date(Math.max(along(Date.parse(iso)), Date.parse(after))).toISOString();
  if (which === 'agreeBy') next.solutionsUntil = push(t.solutionsUntil, next.agreeBy);
  if (which !== 'voteUntil') next.voteUntil = push(t.voteUntil, next.solutionsUntil);
  return next;
}

/**
 * Moves a time (ms) as far as `from` moved to `to`. A move of whole days on this device's clock keeps
 * each time of day, also over a clock change: a meeting at 19:00 stays at 19:00.
 */
function pushBy(from: number, to: number): (at: number) => number {
  const offset = (at: number) => new Date(at).getTimezoneOffset() * MINUTE_MS;
  const by = to - from;
  const onClock = by - (offset(to) - offset(from));
  const days = Math.round(onClock / DAY_MS);
  // A date field holds no seconds: a stored 19:00:42 moved to 19:00 is still whole days.
  if (days < 1 || Math.abs(onClock - days * DAY_MS) >= MINUTE_MS) return (at) => at + by;
  return (at) => {
    const moved = new Date(at);
    return moved.setMilliseconds(moved.getMilliseconds() + onClock);
  };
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
 * everyone else. A community of one needs nobody else, so it is never stuck. An
 * uncounted list (0) reads 0 here too: the box and the move never take that for
 * agreement (`secondsMissing` in moveEffects.ts).
 */
export function shortSecondsNeeded(members: number): number {
  if (!(members > 1)) return 0;
  return Math.max(1, Math.min(members - 1, Math.max(2, Math.ceil(members / 5))));
}

// ---------------------------------------------------------------------------
// The step a short issue shows.

/**
 * The step to show for the contract's stage: a short issue at `discussion` reads
 * as Solutions. Only the code that writes `set_stage`, or compares with the
 * contract, uses the stage itself.
 */
export function pathStage(stage: Step, short: boolean): Step {
  return short && stage === 'discussion' ? 'proposals' : stage;
}

/** A short issue's three steps, as stages; its result has no number. */
export const SHORT_STEPS = ['problem', 'proposals', 'vote'] as const;

/** 1, 2 or 3, for "Step {n} of 3"; null at the result. */
export function shortStepNumber(stage: Step): number | null {
  const at = (SHORT_STEPS as readonly Step[]).indexOf(pathStage(stage, true));
  return at < 0 ? null : at + 1;
}

/**
 * A short issue may be waiting for the people who can move it on: at Problem always (they ask
 * others to agree, or open solutions), later once the step's date has passed. Home lists such
 * issues first for them; what they can do now is the box's to say (progress.ts).
 */
export function waitsForMovers(t: Timetable, stage: Step, now: number): boolean {
  if (stage === 'problem' || stage === 'discussion') return true;
  if (stage === 'proposals') return Date.parse(t.solutionsUntil) <= now;
  return stage === 'vote' && Date.parse(t.voteUntil) <= now;
}

// ---------------------------------------------------------------------------
// Who agreed that it matters.

/**
 * How many people besides the starter say the problem matters (`votes`: id to
 * 'up' or 'down'). With `members`, only people on that list count: someone who
 * left does not. Pass null, never an empty list, while the list is not read.
 */
export function othersSeconding(
  votes: Readonly<Record<string, string>>,
  starterId: string,
  members: readonly string[] | null,
): number {
  const starter = starterId.toLowerCase();
  const list = members ? new Set(members.map((m) => m.toLowerCase())) : null;
  const people = new Set<string>();
  for (const [id, vote] of Object.entries(votes)) {
    const person = id.toLowerCase();
    if (vote === 'up' && person !== starter && (!list || list.has(person))) people.add(person);
  }
  return people.size;
}

// ---------------------------------------------------------------------------
// The dates.

const HOUR_MS = 60 * 60 * 1000;
/** Opening solutions this late or less changes no date. */
const OPEN_GRACE_MS = DAY_MS;
/** Starting the vote this late or less keeps its planned close. */
const VOTE_GRACE_MS = HOUR_MS;
const MIN_VOTE_MS = VOTE_MIN_HOURS * HOUR_MS;

/** The whole hour at or after `at` (ms). */
const nextHour = (at: number): number => Math.ceil(at / HOUR_MS) * HOUR_MS;

export type MeetingRefusal = 'missing' | 'past' | 'order' | 'shortVote';

/** The timetable of "Around our meetings" from the dates the starter picked, or why it cannot be one. */
export function meetingTimetable(
  d: { agreeBy: string | null; solutionsUntil: string | null; voteUntil: string | null },
  now: number,
): { ok: true; timetable: Timetable } | { ok: false; why: MeetingRefusal } {
  if (!isTime(d.agreeBy) || !isTime(d.solutionsUntil) || !isTime(d.voteUntil)) return { ok: false, why: 'missing' };
  const [agree, solutions, vote] = [d.agreeBy, d.solutionsUntil, d.voteUntil].map((v) => Date.parse(v));
  if (agree <= now) return { ok: false, why: 'past' };
  if (solutions <= agree) return { ok: false, why: 'order' };
  if (vote - solutions < MIN_VOTE_MS) return { ok: false, why: 'shortVote' };
  const iso = (at: number) => new Date(at).toISOString();
  return { ok: true, timetable: { v: 1, kind: 'meetings', agreeBy: iso(agree), solutionsUntil: iso(solutions), voteUntil: iso(vote) } };
}

/**
 * The timetable once solutions open at `now` (ms). Opened over a day late, the
 * dates after it move along, so solutions keep the days their kind gives them;
 * the days are the kind's own, so asking again never adds more. `t` itself when
 * nothing changes. "Around our meetings" never moves by itself: its dates are meetings.
 */
export function openedTimetable(t: Timetable, now: number): Timetable {
  if (t.kind === 'meetings' || now - Date.parse(t.agreeBy) <= OPEN_GRACE_MS) return t;
  const until = nextHour(now + TIMETABLE_DAYS[t.kind][1] * DAY_MS);
  if (until <= Date.parse(t.solutionsUntil)) return t;
  return moveDate(t, 'solutionsUntil', new Date(until).toISOString()) ?? t;
}

/**
 * After solutions opened: the time (ms) the later dates still have to move along from, or null when
 * they stand as they should. `loggedAt` is the opening as the issue's record has it, so a page
 * closed between the record and the dates is put right later; with no record it is `now`.
 */
export function datesDueFrom(t: Timetable, loggedAt: string | null | undefined, now: number): number | null {
  const logged = loggedAt ? Date.parse(loggedAt) : NaN;
  // A record from the future (a wrong clock) never gives solutions more than their time.
  const from = Number.isNaN(logged) ? now : Math.min(logged, now);
  return openedTimetable(t, from) === t ? null : from;
}

/**
 * Before a vote starts: the time (ms) its solutions opened, when they opened late and the dates that
 * move along were never saved (the page was closed in between), so solutions still have days to come.
 * Null when the dates stand, when no opening is on record, or when those days have passed anyway.
 */
export function datesStillLost(t: Timetable, loggedAt: string | null | undefined, now: number): number | null {
  const from = loggedAt ? datesDueFrom(t, loggedAt, now) : null;
  return from !== null && Date.parse(openedTimetable(t, from).solutionsUntil) > now ? from : null;
}

/**
 * When a vote started at `now` (ms) closes: the planned time, or, over an hour
 * late, its full length from now. Never under 24 hours away, so a vote planned
 * for exactly 24 hours and started some minutes late closes a little later.
 */
export function voteCloseFor(t: Timetable, now: number): string {
  const planned = Date.parse(t.voteUntil);
  const late = now - Date.parse(t.solutionsUntil) > VOTE_GRACE_MS;
  const close = late ? nextHour(now + voteLengthMs(t)) : planned;
  if (close - now < MIN_VOTE_MS) return new Date(nextHour(now + MIN_VOTE_MS)).toISOString();
  return late ? new Date(close).toISOString() : t.voteUntil;
}

/** Which planned dates are still ahead, for the line under the steps: all three, the vote's, or none. */
export function datesAhead(t: Timetable, stage: Step, now: number): 'all' | 'vote' | null {
  const step = shortStepOf(stage);
  if (step !== 'problem' && step !== 'solutions') return null;
  if (step === 'problem' && now < Date.parse(t.agreeBy)) return 'all';
  return now < Date.parse(t.solutionsUntil) ? 'vote' : null;
}

// ---------------------------------------------------------------------------
// What a write of the property does (services/contracts/timetable.ts makes it):
// `stage` and `stored` are read from the issue just before.

/** 'none': the issue holds no timetable this app can read. */
export type TimetableRefusal = 'leftProblem' | 'none' | 'earlier' | 'closed';

export type TimetableChoice =
  | { do: 'write'; timetable: Timetable }
  /** Nothing to write: the issue holds this one already. */
  | { do: 'keep'; timetable: Timetable }
  | { do: 'refuse'; why: TimetableRefusal };

/**
 * Adding a timetable to an issue: once, and only at Problem. One that is there
 * already is kept (a lost answer, a second press). A value this app cannot read
 * is never overwritten: a later version may have written it.
 */
export function addChoice(stage: Step | null, stored: unknown, t: Timetable): TimetableChoice {
  const there = parseTimetable(stored);
  if (there) return { do: 'keep', timetable: there };
  if (stored !== undefined && stored !== null && stored !== '') return { do: 'refuse', why: 'none' };
  return stage === 'problem' ? { do: 'write', timetable: t } : { do: 'refuse', why: 'leftProblem' };
}

/** Moving a date later: `agreeBy` only at Problem, `solutionsUntil` until the vote starts. */
export function moveChoice(
  stage: Step | null,
  stored: unknown,
  which: 'agreeBy' | 'solutionsUntil',
  to: string,
): TimetableChoice {
  const there = parseTimetable(stored);
  if (!there) return { do: 'refuse', why: 'none' };
  const open = stage === 'problem' || (which === 'solutionsUntil' && (stage === 'discussion' || stage === 'proposals'));
  if (!open) return { do: 'refuse', why: 'closed' };
  const moved = moveDate(there, which, to);
  if (!moved) return { do: 'refuse', why: 'earlier' };
  return Date.parse(moved[which]) === Date.parse(there[which]) ? { do: 'keep', timetable: there } : { do: 'write', timetable: moved };
}
