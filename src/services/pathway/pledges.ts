// Pledges on a result: what a person promised to do, their short updates, and
// the changes they made to it. Each is a comment of the issue with a category of
// its own and JSON as its text (`add_comment`), so no contract change:
//
// - a pledge is a top-level comment, `pledge`;
// - an update is a reply to it, `pledge-update`;
// - a change (another date, a pause, the end) is a reply to it, `pledge-change`.
//
// The contract takes any reply from anyone, so what counts is settled here, in
// `pledgesOf`: an update from the pledger, or from the starter or a co-author who
// says they logged it for them; a change from the pledger alone. Only the pledger's
// own "done" closes a pledge: a logged one is a report, and the pledge stays open
// until they give an update themselves. Everything else,
// and anything this app would not have written, is left out: these words stand
// next to a person's name.
//
// Days are calendar days ('YYYY-MM-DD') on the reader's device. They are built
// from local getters and never parsed: `new Date('2027-04-30')` is midnight UTC,
// which is still 29 April in the Americas.
//
// Pure: no network, no storage, no clock, nothing from the app's i18n, so Node's
// test runner reads it (npm run test:pathway).
import { sanitizeExternalUrl } from '../../utils/urlSafety.ts';

export const PLEDGE = 'pledge';
export const PLEDGE_UPDATE = 'pledge-update';
export const PLEDGE_CHANGE = 'pledge-change';
/** The categories this app writes. */
export type PledgeCategory = typeof PLEDGE | typeof PLEDGE_UPDATE | typeof PLEDGE_CHANGE;

/** 'pledge' or anything that starts with 'pledge-': never a cause or a reply to one. */
export function isPledgeCategory(category: unknown): boolean {
  return typeof category === 'string' && (category === PLEDGE || category.startsWith(`${PLEDGE}-`));
}

/**
 * The comments without pledges, their replies by category, and any reply whose
 * parent is a pledge (at any depth: a reply to such a reply goes too). Give it the
 * deleted comments as well: a deleted pledge still takes its replies along.
 */
export function withoutPledges<T extends { id: string; parentId?: string | null; category?: unknown }>(comments: readonly T[]): T[] {
  if (!comments.some((c) => isPledgeCategory(c.category))) return [...comments];
  const byId = new Map(comments.map((c) => [c.id, c] as const));
  const ofPledge = (comment: T): boolean => {
    const seen = new Set<string>();
    for (let at: T | undefined = comment; at && !seen.has(at.id); at = at.parentId ? byId.get(at.parentId) : undefined) {
      if (isPledgeCategory(at.category)) return true;
      seen.add(at.id);
    }
    return false;
  };
  return comments.filter((c) => !ofPledge(c));
}

export type PledgeEvery = '1m' | '3m' | '6m' | 'once';
export type PledgeShow = 'full' | 'first' | 'member';
export type UpdateStatus = 'done' | 'underway' | 'stuck' | 'notstarted';
export type ChangeKind = 'date' | 'pause' | 'end';

/** `part` when the winning solution lists no steps. */
export const WHOLE_RESULT = -1;
const PART_LAST = 99;
/** The longest of each, in characters. */
export const PLEDGE_MAX = { text: 280, scope: 120, cond: 160, update: 280, count: 80, why: 200, link: 500 } as const;
/** No comment this app writes is longer; a longer one is not read. */
const JSON_MAX = 4000;

const EVERY: readonly PledgeEvery[] = ['1m', '3m', '6m', 'once'];
const MONTHS: Record<Exclude<PledgeEvery, 'once'>, number> = { '1m': 1, '3m': 3, '6m': 6 };
const SHOW: readonly PledgeShow[] = ['full', 'first', 'member'];
const STATUS: readonly UpdateStatus[] = ['done', 'underway', 'stuck', 'notstarted'];
const CHANGES: readonly ChangeKind[] = ['date', 'pause', 'end'];

// ─── Calendar days ──────────────────────────────────────────────────────────

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');
const daysIn = (year: number, month: number): number =>
  month === 2 ? (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(month) ? 30 : 31;
const parts = (day: string): [number, number, number] => day.split('-').map(Number) as [number, number, number];

/** The calendar day of a moment, on this device. */
export function dayOf(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Whether it is a day that exists, as 'YYYY-MM-DD'. */
export function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = parts(v);
  return y >= 1000 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
}

/** The same day n months on, or that month's last day: 31 January and one month is the last day of February. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = parts(day);
  const months = y * 12 + (m - 1) + n;
  const year = Math.floor(months / 12);
  const month = (months % 12) + 1;
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(d, daysIn(year, month)))}`;
}

/** "3 Mar", with the year when it is not this year's. */
export function dayWords(day: string, locale: string, now: number): string {
  if (!isDay(day)) return '';
  const [y, m, d] = parts(day);
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric',
    month: 'short',
    ...(y === new Date(now).getFullYear() ? {} : { year: 'numeric' }),
  }).format(new Date(y, m - 1, d, 12));
}

// ─── The comments as both layers hold them ──────────────────────────────────

/** One comment as both layers' `get_comments` hold it (`issueCommentsOf` makes it). */
export interface IssueComment {
  id: string;
  author: string;
  text: string;
  parentId: string | null;
  /** When it was written (ms). */
  at: number;
  category: string;
  deleted: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const idOf = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
/** The first moment of the year 9000: days stay four-digit years, which compare as text. */
const TIME_END = Date.UTC(9000, 0, 1);

function commentOf(raw: unknown): IssueComment | null {
  if (!isObj(raw)) return null;
  const id = idOf(raw.id);
  const { author, timestamp } = raw;
  if (!id || typeof author !== 'string' || !author) return null;
  if (typeof timestamp !== 'number' || !(timestamp > 0 && timestamp < TIME_END)) return null;
  const parent = idOf(raw.parentId);
  const deleted = !!raw.deleted;
  return {
    id,
    author,
    text: !deleted && typeof raw.text === 'string' ? raw.text : '',
    parentId: parent && parent !== '0' ? parent : null,
    at: timestamp,
    category: typeof raw.category === 'string' ? raw.category : '',
    deleted,
  };
}

/**
 * The issue's comments, from an object by id (a real issue) or an array (the
 * demo); null for any other answer. Rows without an id, an author or a time are
 * left out.
 */
export function issueCommentsOf(raw: unknown): IssueComment[] | null {
  if (!raw || typeof raw !== 'object') return null;
  // The demo layer answers a refusal this way.
  if (!Array.isArray(raw) && typeof (raw as { error?: unknown }).error === 'string') return null;
  return Object.values(raw).map(commentOf).filter((c): c is IssueComment => c !== null);
}

/** The ids of the comments of `by` that say exactly this, in the same place: an answer that was lost is looked for with them. */
export function idsSaying(
  comments: readonly IssueComment[],
  said: { by: string; category: PledgeCategory; parentId: string | null; value: string },
): string[] {
  return comments
    .filter((c) => !c.deleted && c.category === said.category && c.parentId === said.parentId && c.text === said.value && same(c.author, said.by))
    .map((c) => c.id);
}

// ─── What a pledge says now ─────────────────────────────────────────────────

export interface PledgeUpdate {
  id: string;
  status: UpdateStatus;
  text: string;
  count: string;
  link: string;
  day: string;
  at: number;
  /** Who wrote it (agent id). */
  by: string;
  /** Written by the starter or a co-author, for the pledger. */
  logged: boolean;
}

export interface DateMove { from: string; to: string; day: string; why: string }

export interface Pledge {
  id: string;
  author: string;
  /** The step's index in the winning solution's list, or WHOLE_RESULT. */
  part: number;
  text: string;
  scope: string;
  cond: string;
  /** The date it has now. */
  by: string;
  every: PledgeEvery;
  show: PledgeShow;
  madeDay: string;
  state: 'open' | 'paused' | 'done' | 'ended';
  /** Only while it is paused. */
  pausedUntil: string | null;
  /** Oldest first. */
  moves: DateMove[];
  /** Newest first. */
  updates: PledgeUpdate[];
  ended: { day: string; why: string } | null;
  nextDue: string | null;
  quiet: { kind: 'since' | 'never'; day: string } | null;
}

const tidy = (typed: string): string => typed.trim().replace(/\n{3,}/g, '\n\n');
const lengthOf = (text: string): number => [...text].length;
const cut = (text: string, max: number): string => (lengthOf(text) <= max ? text : [...text].slice(0, max).join('').trimEnd());

/** Words that may be missing: '' then. Null when there is something else in their place. */
function words(v: unknown, max: number): string | null {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' ? cut(tidy(v), max) : null;
}

const oneOf = <T extends string>(all: readonly T[], v: unknown): T | null => all.find((x) => x === v) ?? null;

/** A comment's JSON, when it is one this version wrote. */
function jsonOf(text: string): Record<string, unknown> | null {
  if (text.length > JSON_MAX) return null;
  try {
    const v: unknown = JSON.parse(text);
    return isObj(v) && v.v === 1 ? v : null;
  } catch {
    return null;
  }
}

/** The link as it may be opened, or ''. A long one is dropped, not cut: a cut link leads elsewhere. */
function linkOf(v: unknown): string {
  const link = typeof v === 'string' ? sanitizeExternalUrl(v) : null;
  return link && link.length <= PLEDGE_MAX.link ? link : '';
}

type Written = Pick<Pledge, 'part' | 'text' | 'scope' | 'cond' | 'by' | 'every' | 'show'>;

function readPledge(text: string): Written | null {
  const v = jsonOf(text);
  if (!v) return null;
  const { part, by } = v;
  const said = words(v.text, PLEDGE_MAX.text);
  const scope = words(v.scope, PLEDGE_MAX.scope);
  const cond = words(v.cond, PLEDGE_MAX.cond);
  const every = oneOf(EVERY, v.every);
  const show = oneOf(SHOW, v.show);
  if (typeof part !== 'number' || !Number.isInteger(part) || part < WHOLE_RESULT || part > PART_LAST) return null;
  // A condition that cannot be read is not dropped: the promise would read as one without it.
  if (!said || scope === null || cond === null || !isDay(by) || !every || !show) return null;
  return { part, text: said, scope, cond, by, every, show };
}

type WrittenUpdate = Pick<PledgeUpdate, 'status' | 'text' | 'count' | 'link'> & { logged: boolean };

function readUpdate(text: string): WrittenUpdate | null {
  const v = jsonOf(text);
  if (!v) return null;
  const status = oneOf(STATUS, v.status);
  const said = words(v.text, PLEDGE_MAX.update);
  const count = words(v.count, PLEDGE_MAX.count);
  if (!status || !said || count === null) return null;
  return { status, text: said, count, link: linkOf(v.link), logged: v.logged === true };
}

type WrittenChange = { kind: 'date' | 'pause'; to: string; why: string } | { kind: 'end'; why: string };

function readChange(text: string): WrittenChange | null {
  const v = jsonOf(text);
  if (!v) return null;
  const kind = oneOf(CHANGES, v.kind);
  const why = words(v.why, PLEDGE_MAX.why);
  if (!kind || why === null) return null;
  if (kind === 'end') return { kind, why };
  return isDay(v.to) ? { kind, to: v.to, why } : null;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const later = (a: string, b: string): string => (a > b ? a : b);

function pledgeOf(comment: IssueComment, replies: readonly IssueComment[], isMover: (id: string) => boolean, today: string): Pledge | null {
  const written = readPledge(comment.text);
  if (!written) return null;
  const madeDay = dayOf(comment.at);
  const updates: PledgeUpdate[] = [];
  const moves: DateMove[] = [];
  let by = written.by;
  let ended: Pledge['ended'] = null;
  /** The pause that is the latest thing said, if one is. */
  let pause: string | null = null;

  for (const reply of replies) {
    const mine = same(reply.author, comment.author);
    const day = dayOf(reply.at);
    if (reply.category === PLEDGE_UPDATE) {
      const update = readUpdate(reply.text);
      if (!update || !(mine || (update.logged && isMover(reply.author)))) continue;
      updates.push({ ...update, id: reply.id, day, at: reply.at, by: reply.author, logged: !mine });
      // Only the pledger ends their pause: an update logged for them while it lasts leaves it. From its day
      // on it is over, and a logged update counts as it always does.
      if (mine || (pause !== null && day >= pause)) pause = null;
      continue;
    }
    const change = mine ? readChange(reply.text) : null;
    if (!change) continue;
    if (change.kind === 'end') {
      ended = { day, why: change.why };
      break; // nothing after the end counts
    }
    if (change.kind === 'pause') {
      pause = change.to;
    } else if (change.to !== by) {
      moves.push({ from: by, to: change.to, day, why: change.why });
      by = change.to;
      pause = null;
    }
  }
  updates.reverse();

  const last = updates[0] ?? null;
  // Only the pledger closes their pledge, or opens it again.
  const own = updates.find((u) => !u.logged) ?? null;
  const reported = last !== null && last.logged && last.status === 'done';
  const state = ended ? 'ended' : own?.status === 'done' ? 'done' : pause !== null && today < pause ? 'paused' : 'open';
  let nextDue: string | null = null;
  if (state === 'open' || state === 'paused') {
    if (pause !== null) nextDue = pause;
    // Reported done by someone else: a month for the pledger to say so themselves.
    else if (written.every === 'once' && reported) nextDue = later(by, addMonths(last.day, 1));
    else if (written.every === 'once') nextDue = last && last.day >= by ? null : by;
    else {
      const heard = [last?.day ?? '', moves[moves.length - 1]?.day ?? ''].reduce(later, madeDay);
      const due = addMonths(heard, MONTHS[written.every]);
      nextDue = by > heard && by < due ? by : due;
    }
  }
  // The due day itself is not late.
  const quiet: Pledge['quiet'] = state !== 'open' || nextDue === null || today <= nextDue
    ? null
    : last ? { kind: 'since', day: last.day } : { kind: 'never', day: nextDue };

  return {
    ...written,
    id: comment.id,
    author: comment.author,
    by,
    madeDay,
    state,
    pausedUntil: state === 'paused' ? pause : null,
    moves,
    updates,
    ended,
    nextDue,
    quiet,
  };
}

/** The issue's pledges as they stand at `now`, oldest first. `movers`: the starter and the co-authors. */
export function pledgesOf(comments: readonly IssueComment[], ctx: { movers: readonly string[]; now: number }): Pledge[] {
  const movers = new Set(ctx.movers.map((id) => id.toLowerCase()));
  const isMover = (id: string): boolean => movers.has(id.toLowerCase());
  const today = dayOf(ctx.now);
  // The sort is stable: comments of one moment keep the contract's order.
  const standing = comments.filter((c) => !c.deleted && isPledgeCategory(c.category)).sort((a, b) => a.at - b.at);
  const replies = new Map<string, IssueComment[]>();
  for (const c of standing) {
    if (c.parentId === null || (c.category !== PLEDGE_UPDATE && c.category !== PLEDGE_CHANGE)) continue;
    const list = replies.get(c.parentId);
    if (list) list.push(c);
    else replies.set(c.parentId, [c]);
  }
  return standing
    .filter((c) => c.category === PLEDGE && c.parentId === null)
    .map((c) => pledgeOf(c, replies.get(c.id) ?? [], isMover, today))
    .filter((p): p is Pledge => p !== null);
}

/** Open or paused: still a promise someone is keeping. */
export function isStanding(p: Pledge): boolean {
  return p.state === 'open' || p.state === 'paused';
}

export interface ReportedCount { id: string; day: string; count: string; pledge: Pledge; by: string; logged: boolean }

/** Every count given in an update, newest first. */
export function reportedCounts(pledges: readonly Pledge[]): ReportedCount[] {
  return pledges
    .flatMap((pledge) => pledge.updates.filter((u) => u.count).map((u) => ({ pledge, u })))
    .sort((a, b) => b.u.at - a.u.at)
    .map(({ pledge, u }) => ({ id: u.id, day: u.day, count: u.count, pledge, by: u.by, logged: u.logged }));
}

/**
 * As a list shows them (from `pledgesOf`'s order): the reader's own first, then
 * standing, done, ended; within each, newest first. Quiet ones stay where they are.
 */
export function pledgesInOrder(pledges: readonly Pledge[], me: string): Pledge[] {
  const group = (p: Pledge): number => (me && same(p.author, me) ? 0 : isStanding(p) ? 1 : p.state === 'done' ? 2 : 3);
  return [...pledges].reverse().sort((a, b) => group(a) - group(b));
}

/**
 * One step's pledges (from `pledgesInOrder`) with each writer's first one before anyone's second:
 * whoever writes many does not push the others out of sight. The reader's own stay on top.
 */
export function onePerWriterFirst(pledges: readonly Pledge[], me: string): Pledge[] {
  const seen = new Set<string>();
  const [first, more]: [Pledge[], Pledge[]] = [[], []];
  for (const p of pledges) {
    const writer = p.author.toLowerCase();
    if ((me && same(p.author, me)) || !seen.has(writer)) first.push(p);
    else more.push(p);
    seen.add(writer);
  }
  return [...first, ...more];
}

/**
 * The pledges of the community's members, and those of accounts that are not on its list (`outside`):
 * a stranger can write one in an open community, and someone may have left. With no list (null, or an
 * empty one, which no community has) nobody is called an outsider.
 */
export function byMembership(pledges: readonly Pledge[], members: readonly string[] | null): { pledges: Pledge[]; outside: Pledge[] } {
  if (!members?.length) return { pledges: [...pledges], outside: [] };
  const list = new Set(members.map((id) => id.toLowerCase()));
  const isMember = (p: Pledge): boolean => list.has(p.author.toLowerCase());
  return { pledges: pledges.filter(isMember), outside: pledges.filter((p) => !isMember(p)) };
}

/** The reader's soonest due update on this result, or null. */
export function myNextDue(pledges: readonly Pledge[], me: string): string | null {
  const due = pledges
    .filter((p) => me && same(p.author, me) && isStanding(p))
    .map((p) => p.nextDue)
    .filter((day): day is string => day !== null);
  return due.length ? due.sort()[0] : null;
}

/** The names the three forms keep their words under in the tab, and `sent`: what one of them sent and may be there. */
export const pledgeForms = {
  pledge: 'pledge',
  update: (pledgeId: string) => `pledgeUpdate.${pledgeId}`,
  change: (pledgeId: string) => `pledgeChange.${pledgeId}`,
  sent: (form: string) => `${form}.sent`,
};

// ─── What the forms write ───────────────────────────────────────────────────

export type PledgeField = 'part' | 'text' | 'scope' | 'cond' | 'by' | 'status' | 'count' | 'link' | 'to' | 'why' | 'show';
export type FieldWhy = 'missing' | 'long' | 'past' | 'same' | 'link';
type Refused = Partial<Record<PledgeField, FieldWhy>>;
/** `value`: the comment's text. */
export type Checked = { ok: true; value: string } | { ok: false; why: Refused };

/** `show` is null until the person has picked: how their name shows is never chosen for them. */
export interface PledgeForm { part: number | null; text: string; scope: string; cond: string; by: string; every: PledgeEvery; show: PledgeShow | null }
export interface UpdateForm { status: UpdateStatus | null; text: string; count: string; link: string }
export interface ChangeForm { kind: ChangeKind; to: string; why: string }

const checked = (why: Refused, value: Record<string, unknown>): Checked =>
  Object.keys(why).length ? { ok: false, why } : { ok: true, value: JSON.stringify({ v: 1, ...value }) };

/** The pledge to send, or what is wrong with each field. Its date is a day after today. */
export function newPledge(form: PledgeForm, today: string): Checked {
  const why: Refused = {};
  const text = tidy(form.text);
  const scope = tidy(form.scope);
  const cond = tidy(form.cond);
  if (form.part === null || !Number.isInteger(form.part) || form.part < WHOLE_RESULT || form.part > PART_LAST) why.part = 'missing';
  if (!text) why.text = 'missing';
  else if (lengthOf(text) > PLEDGE_MAX.text) why.text = 'long';
  if (lengthOf(scope) > PLEDGE_MAX.scope) why.scope = 'long';
  if (lengthOf(cond) > PLEDGE_MAX.cond) why.cond = 'long';
  if (!isDay(form.by)) why.by = 'missing';
  else if (form.by <= today) why.by = 'past';
  if (!oneOf(SHOW, form.show)) why.show = 'missing';
  return checked(why, {
    part: form.part,
    text,
    ...(scope ? { scope } : {}),
    ...(cond ? { cond } : {}),
    by: form.by,
    every: form.every,
    show: form.show,
  });
}

/** The update to send, or what is wrong. `logged`: the starter or a co-author writes it for the pledger. */
export function newUpdate(form: UpdateForm, logged: boolean): Checked {
  const why: Refused = {};
  const text = tidy(form.text);
  const count = tidy(form.count);
  const link = form.link.trim() ? sanitizeExternalUrl(form.link) : '';
  if (!form.status) why.status = 'missing';
  if (!text) why.text = 'missing';
  else if (lengthOf(text) > PLEDGE_MAX.update) why.text = 'long';
  if (lengthOf(count) > PLEDGE_MAX.count) why.count = 'long';
  if (link === null) why.link = 'link';
  else if (link.length > PLEDGE_MAX.link) why.link = 'long';
  return checked(why, {
    status: form.status,
    text,
    ...(count ? { count } : {}),
    ...(link ? { link } : {}),
    ...(logged ? { logged: true } : {}),
  });
}

/** The change to send, or what is wrong. A new date and a pause's day are days after today, and not the one it has. */
export function newChange(form: ChangeForm, pledge: Pledge, today: string): Checked {
  const refused: Refused = {};
  const why = tidy(form.why);
  if (form.kind !== 'end') {
    if (!isDay(form.to)) refused.to = 'missing';
    else if (form.to <= today) refused.to = 'past';
    else if (form.to === (form.kind === 'date' ? pledge.by : pledge.pausedUntil)) refused.to = 'same';
  }
  if (lengthOf(why) > PLEDGE_MAX.why) refused.why = 'long';
  return checked(refused, { kind: form.kind, ...(form.kind === 'end' ? {} : { to: form.to }), ...(why ? { why } : {}) });
}
