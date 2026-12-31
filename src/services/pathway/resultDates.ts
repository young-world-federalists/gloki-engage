// The aim of a result ("10 of 14 schools by June 2028") and the day it is looked
// at again, as its authors set them.
//
// One issue property per change, `aim_<ms>_<writer>` and `review_<ms>_<writer>`,
// written with the issue's own `set_property` as the notes in followUps.ts are:
// two authors who save at the same moment never overwrite each other, and what
// it was before stays there to be shown. That history is the safeguard: any author
// can correct either one, and the page shows every change of the review day.
//
// The contract checks none of it. Each change carries a number, one more than the
// latest its writer saw, and the highest wins; a number that skips ahead is ignored,
// so nobody can lock an aim or a review day for good.
//
// Pure: no network, no storage, nothing from the app's i18n (npm run test:pathway).
import { addMonths, dayOf, isDay } from './pledges.ts';

const AIM_PREFIX = 'aim_';
const REVIEW_PREFIX = 'review_';
/** The longest aim, in characters. */
export const AIM_MAX = 160;
/** A result is looked at again this many months after its vote closed, unless an author moves the day. */
const REVIEW_MONTHS = 6;
/** The review day is at most this many months after the day it is set. */
const REVIEW_MONTHS_MAX = 24;

type Properties = Readonly<Record<string, unknown>> | null | undefined;

/**
 * `setAt` and `by` are as the writer's app said. Only an author can write the property, but the contract
 * does not check what is in it, so `by` can name anyone: a screen gives a name only when `by` is the
 * starter or a co-author (`usePledges().movesIssue`).
 */
export interface Aim {
  aim: string;
  setAt: string;
  by: string;
  /** Its place among the changes, from 1; 0 when the writer gave none. */
  n: number;
}

/** One change of the review day; `by` and `setAt` as for an aim. */
export interface ReviewChange {
  /** The day it was; null when there was none. */
  from: string | null;
  to: string;
  by: string;
  setAt: string;
}

export interface ReviewDate {
  /** The day it is now. */
  on: string;
  /** Every change, newest first; none for the day a result starts with. */
  changes: ReviewChange[];
  /** The highest number among the changes, 0 without one. */
  n: number;
}

/** A moment as `toISOString` writes it. Other forms are read differently by time zone or browser. */
const isMoment = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v) && !Number.isNaN(Date.parse(v));

interface Entry { key: string; setAt: string; by: string; v: Record<string, unknown> }

/** The entries under a prefix that this app wrote, oldest first. */
function entriesOf(properties: Properties, prefix: string): Entry[] {
  const out: Entry[] = [];
  for (const [key, value] of Object.entries(properties ?? {})) {
    if (!key.startsWith(prefix) || typeof value !== 'string' || !value) continue;
    try {
      const v = JSON.parse(value) as Record<string, unknown> | null;
      if (!v || typeof v !== 'object' || v.v !== 1 || !isMoment(v.setAt) || typeof v.by !== 'string' || !v.by) continue;
      out.push({ key, setAt: v.setAt, by: v.by, v });
    } catch {
      // Not one this app wrote.
    }
  }
  return out.sort((a, b) => Date.parse(a.setAt) - Date.parse(b.setAt) || (a.key < b.key ? -1 : 1));
}

const numberOf = (v: unknown): number => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : 0);

/** Changes (oldest first) by their number, then by time. One that skips ahead of the highest before it is left out. */
function inTurn<T extends { n: number }>(changes: readonly T[]): T[] {
  let top = 0;
  return [...changes].sort((a, b) => a.n - b.n).filter(({ n }) => {
    if (n > top + 1) return false;
    top = Math.max(top, n);
    return true;
  });
}

const keyOf = (prefix: string, by: string, at: Date): string => {
  const writer = by.replace(/^0x/i, '').slice(0, 8).toLowerCase().replace(/[^0-9a-z]/g, '');
  return `${prefix}${at.getTime()}_${writer || 'x'}`;
};

/**
 * The aim now, and the one before it when it said something else; null when none was set. The
 * changes go by the number each writer gave (one more than the aim they saw), then by time: by time
 * alone, an aim from a device whose clock runs ahead would hide every later one.
 */
export function aimOf(properties: Properties): { now: Aim; was: Aim | null } | null {
  const read: Aim[] = [];
  for (const { v, setAt, by } of entriesOf(properties, AIM_PREFIX)) {
    const aim = typeof v.aim === 'string' ? [...v.aim.trim()].slice(0, AIM_MAX).join('').trimEnd() : '';
    if (aim) read.push({ aim, setAt, by, n: numberOf(v.n) });
  }
  const aims = inTurn(read);
  const now = aims.pop();
  if (!now) return null;
  return { now, was: aims.reverse().find((a) => a.aim !== now.aim) ?? null };
}

/** The property to write for a new aim, or why not. `by` is the writer's agent id; `current`, the aim it replaces. */
export function newAim(
  typed: string,
  by: string,
  current: Aim | null,
  at: Date = new Date(),
): { ok: true; key: string; value: string } | { ok: false; why: 'empty' | 'long' } {
  const aim = typed.trim();
  if (!aim) return { ok: false, why: 'empty' };
  if ([...aim].length > AIM_MAX) return { ok: false, why: 'long' };
  return { ok: true, key: keyOf(AIM_PREFIX, by, at), value: JSON.stringify({ v: 1, aim, setAt: at.toISOString(), by, n: (current?.n ?? 0) + 1 }) };
}

/** When the vote closed: the earlier of its closing time and its recorded end, of those that are known. */
export function voteClosedAt(closesAt: string | null, endedAt: string | null): string | null {
  const known = [closesAt, endedAt].filter((t): t is string => t !== null && !Number.isNaN(Date.parse(t)));
  return known.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

/** The last day a review can be set to on `today`. */
export const reviewDayMax = (today: string): string => addMonths(today, REVIEW_MONTHS_MAX);

/** Within reach of the day it was set. A day's grace on both sides: the reader may be in another time zone. */
function inReach(on: string, setAt: string): boolean {
  const at = Date.parse(setAt);
  const DAY_MS = 24 * 60 * 60 * 1000;
  return on >= dayOf(at - DAY_MS) && on <= reviewDayMax(dayOf(at + DAY_MS));
}

/**
 * The day the result is looked at again: six months after the vote closed, then the day an author
 * set last, earlier or later, with every change. A day out of reach of the moment it was set is
 * ignored. Null when the closing was not recorded and nobody set a day.
 */
export function reviewOf(properties: Properties, closedAt: string | null): ReviewDate | null {
  const closed = closedAt === null ? NaN : Date.parse(closedAt);
  let on = Number.isNaN(closed) ? null : addMonths(dayOf(closed), REVIEW_MONTHS);
  let top = 0;
  const changes: ReviewChange[] = [];
  const read = entriesOf(properties, REVIEW_PREFIX)
    .flatMap(({ v, setAt, by }) => (isDay(v.on) && inReach(v.on, setAt) ? [{ to: v.on, setAt, by, n: numberOf(v.n) }] : []));
  for (const { to, setAt, by, n } of inTurn(read)) {
    top = n;
    if (to === on) continue;
    changes.unshift({ from: on, to, by, setAt });
    on = to;
  }
  return on === null ? null : { on, changes, n: top };
}

/** The property to write for a new review day, or why not: from tomorrow to two years ahead, and not the day it has. */
export function newReviewDate(
  on: string,
  current: ReviewDate | null,
  today: string,
  by: string,
  at: Date = new Date(),
): { ok: true; key: string; value: string } | { ok: false; why: 'missing' | 'range' | 'same' } {
  if (!isDay(on)) return { ok: false, why: 'missing' };
  if (on <= today || on > reviewDayMax(today)) return { ok: false, why: 'range' };
  if (on === current?.on) return { ok: false, why: 'same' };
  return { ok: true, key: keyOf(REVIEW_PREFIX, by, at), value: JSON.stringify({ v: 1, on, setAt: at.toISOString(), by, n: (current?.n ?? 0) + 1 }) };
}
