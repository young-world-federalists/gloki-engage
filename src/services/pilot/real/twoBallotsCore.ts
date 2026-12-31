// The pure part of the round's two secret polls (docs/PILOT.md, decision 6):
// which ballot link a device follows, whether two polls are one round's vote,
// choices to and from labels, what a second Send may do. No network, no
// storage, no clock but the one passed in. Tested in twoBallotsCore.test.ts;
// used by twoBallots.ts.
import { sha256 } from '@noble/hashes/sha2.js';
import { repeats } from '../../ballot/crowd.ts';
import { draftIdOfLabel, methodResult, quadraticProblem, resultOf } from '../rules.ts';
import type { BallotKind, BallotLink, BoxCheck, RoundResult, TwoBallotChoices, TwoBallotState } from '../types.ts';

export const otherKind = (kind: BallotKind): BallotKind => (kind === 'approval' ? 'quadratic' : 'approval');

// ─── The link ───────────────────────────────────────────────────────────────

/** Reads `pilot_ballot`; null when it is not a link this build can follow. Poll 1 decides, poll 2 compares, always. */
export function parseLink(value: unknown): BallotLink | null {
  let v: unknown = value;
  if (typeof v === 'string') {
    try { v = JSON.parse(v); } catch { return null; }
  }
  if (!v || typeof v !== 'object') return null;
  const l = v as Partial<BallotLink>;
  const ok =
    l.v === 1 &&
    typeof l.contract === 'string' && /^0x[0-9a-f]{64}$/.test(l.contract) &&
    typeof l.server === 'string' && /^https?:\/\/[^\s]+$/.test(l.server) &&
    typeof l.agent === 'string' && /^0x[0-9a-fA-F]{40}$/.test(l.agent) &&
    l.deciding === 1 && l.comparison === 2;
  return ok ? { v: 1, contract: l.contract!, server: l.server!, agent: l.agent!, deciding: 1, comparison: 2 } : null;
}

const trimmed = (url: string): string => url.replace(/\/+$/, '');

export const sameLink = (a: BallotLink, b: BallotLink): boolean =>
  a.contract === b.contract && trimmed(a.server) === trimmed(b.server) && a.agent.toLowerCase() === b.agent.toLowerCase() &&
  a.deciding === b.deciding && a.comparison === b.comparison;

/** What a device noted of a round's vote when it first read it: which draft each number of a ballot is for. */
export interface NotedPolls {
  decides: BallotKind;
  draftIds: number[];
}

/** The note kept beside the first link, or null when there is none this app can read. */
export function parseNoted(value: unknown): NotedPolls | null {
  const n = (value && typeof value === 'object' ? value : {}) as Partial<NotedPolls>;
  const ids = Array.isArray(n.draftIds) && n.draftIds.length > 0 && n.draftIds.every((id) => Number.isSafeInteger(id) && id >= 1);
  return ids && (n.decides === 'approval' || n.decides === 'quadratic') ? { decides: n.decides, draftIds: [...n.draftIds!] } : null;
}

export type LinkVerdict =
  | { status: 'none' }
  | { status: 'unusable'; reason: string; link: BallotLink | null }
  | { status: 'ok'; link: BallotLink };

/**
 * What a device makes of the value of `pilot_ballot`, given the link it first
 * saw for this round. An author of the issue can rewrite or remove the
 * property, so the first one stays: anything else is unusable, never "no
 * ballot yet". `boxes` is whether this build names ballot boxes.
 */
export function linkVerdict(value: unknown, first: BallotLink | null, boxes: boolean): LinkVerdict {
  const empty = value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
  if (empty) return first ? { status: 'unusable', reason: 'the round no longer names the ballot this device saw first', link: first } : { status: 'none' };
  const link = parseLink(value);
  if (!link) return { status: 'unusable', reason: 'the round\'s ballot link cannot be read', link: first };
  if (first && !sameLink(first, link)) return { status: 'unusable', reason: 'the round names another ballot than the one this device saw first', link: first };
  if (!boxes) return { status: 'unusable', reason: 'this build names no ballot boxes', link };
  return { status: 'ok', link };
}

// ─── The closing time ───────────────────────────────────────────────────────

/**
 * The shortest time a vote stays open, in milliseconds. The boxes put ballots
 * on the ledger together until their hand-in margin before the close (600 s,
 * HANDIN_RULES in services/ballot/handin.ts); after that each goes alone, with
 * no others to stand among.
 */
export const SHORTEST_VOTE = 30 * 60_000;
/** How far the polls' closing time may be from the round's, in milliseconds. */
const SAME_TIME = 60_000;

/** Why a vote cannot be set up to close at `closesAt`, as an error code, or null. All in milliseconds. */
export function closingProblem(closesAt: number, roundCloses: number, now: number, shortest = SHORTEST_VOTE): 'settings-changed' | 'closes-in-the-past' | 'closes-too-soon' | null {
  if (!(Math.abs(closesAt - roundCloses) <= SAME_TIME)) return 'settings-changed';
  if (closesAt <= now) return 'closes-in-the-past';
  return closesAt - now < shortest ? 'closes-too-soon' : null;
}

// ─── The two polls ──────────────────────────────────────────────────────────

/** What the checks need of one poll as read; times in seconds. */
export interface PollFacts {
  poll: number;
  kind: BallotKind;
  labels: string[];
  credits: number;
  minRoll: number;
  closesAt: number;
  opensAt: number;
  openingEndsAt: number;
  cast: number;
  counted: number;
  spoiled: number;
  /** Whether a device would seal a ballot to it (the boxes' own chain, safe times). */
  safe: boolean;
  subject: string;
  scope: bigint;
  /** The scope this device works out from the subject and the poll's number. */
  ownScope: bigint;
  /** The roll as this reading had it. */
  roll: readonly bigint[];
}

/** What the round says its vote must be. A public reader knows only the deciding method. */
export interface Expected {
  decides: BallotKind;
  credits?: number;
  /** The round's issue. */
  round?: string;
}

/**
 * The reason when a poll's roll lists a voter twice. The ballot contract never
 * does, so such a list was made up on the way: it would make one voter look like several.
 */
export const VOTER_TWICE = 'the voter list names a voter more than once';

/** Why two polls are not this round's vote, or null. */
export function pairProblem(deciding: PollFacts, comparison: PollFacts, expected: Expected): string | null {
  if (repeats(deciding.roll) || repeats(comparison.roll)) return VOTER_TWICE;
  if (deciding.poll !== 1 || comparison.poll !== 2) return 'the polls are not numbered 1 and 2';
  if (deciding.kind !== expected.decides) return 'the deciding poll does not use the round\'s method';
  if (comparison.kind !== otherKind(expected.decides)) return 'the comparison poll does not use the other method';
  const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);
  if (!same(deciding.labels, comparison.labels)) return 'the two polls have different drafts';
  if (draftIdsOf(deciding.labels) === null) return 'the polls\' labels are not drafts';
  if (deciding.closesAt !== comparison.closesAt) return 'the two polls close at different times';
  if (deciding.opensAt !== comparison.opensAt || deciding.openingEndsAt !== comparison.openingEndsAt) return 'the two polls are opened at different times';
  if (deciding.subject !== comparison.subject || (expected.round !== undefined && deciding.subject !== expected.round)) return 'the ballot is about something else';
  if (!same(deciding.roll, comparison.roll)) return 'the two polls were read with different rolls';
  for (const p of [deciding, comparison]) {
    if (p.scope !== p.ownScope) return `poll ${p.poll} has a scope that is not its own`;
    if (!p.safe) return `poll ${p.poll} is not sealed to the ballot boxes' chain, or not safely`;
    if (p.roll.length < p.minRoll) return 'the roll is smaller than the polls ask for';
    if (p.kind === 'quadratic' && expected.credits !== undefined && p.credits !== expected.credits) return 'the quadratic poll has other credits than the round';
  }
  if (deciding.scope === comparison.scope) return 'the two polls share one scope';
  return null;
}

/** Whether a roll holds two papers of one member. That is certain: both are in this device's own copy, and an honest set-up takes one per member. */
export function namesTwice(roll: readonly bigint[], papers: readonly { agent: string; commitment: bigint }[]): boolean {
  const owner = new Map(papers.map((p) => [p.commitment, p.agent.toLowerCase()]));
  const known = [...new Set(roll)].flatMap((c) => owner.get(c) ?? []);
  return new Set(known).size !== known.length;
}

/**
 * Why a roll does not match the community's ballot papers as this device has
 * them, or null. A paper that no member it knows holds may be a vote nobody
 * should have, or that of someone who joined just before voting opened and is
 * missing from a copy that lags behind. Members left out are no reason: people
 * who join after voting opened are never on it.
 */
export const rollProblem = ({ strangers }: { strangers: number }): string | null =>
  strangers > 0 ? `the voter list holds ${strangers} ballot ${strangers === 1 ? 'paper' : 'papers'} that this device knows no member for` : null;

type Count = Pick<PollFacts, 'closesAt' | 'opensAt' | 'openingEndsAt' | 'cast' | 'counted' | 'spoiled'>;

/** Whether a poll's totals are its result: as resultsAreOut in secretBallot.ts. `now` in seconds. */
export const isCounted = (p: Count, now: number): boolean =>
  now >= p.opensAt && (p.counted + p.spoiled >= p.cast || (now >= p.openingEndsAt && p.counted + p.spoiled > 0));

/** Where a usable vote stands. */
export function statusOf(deciding: Count, comparison: Count, now: number): Exclude<TwoBallotState['status'], 'none' | 'unusable'> {
  if (now < deciding.closesAt) return 'open';
  return isCounted(deciding, now) && isCounted(comparison, now) ? 'counted' : 'closed';
}

/** Whether nothing about a vote can change any more: every ballot of both polls is opened. */
export const isFinal = (deciding: Count, comparison: Count, now: number): boolean =>
  [deciding, comparison].every((p) => now >= p.opensAt && p.counted + p.spoiled >= p.cast);

/** How long, in seconds, a page that pressed Send asks the organizer's node nothing about the vote. */
export const QUIET_SECONDS = 120;

/**
 * Whether a page answers from its last reading of the vote instead of asking
 * the organizer's node again: during the short quiet after its own Send
 * (never past the close), and once nothing can change any more. Times in
 * seconds. Everyone else's page reads whenever it opens, so whether this
 * device holds a ballot, or when that is due on the ledger, must not count here.
 */
export const keepsReading = (deciding: Count, comparison: Count, readAt: number, quietUntil: number, now: number): boolean =>
  (now < deciding.closesAt && now < quietUntil) || isFinal(deciding, comparison, readAt);

/** One answer for two polls: the worst of the two. */
export function mergeChecks(a: BoxCheck, b: BoxCheck): BoxCheck {
  for (const worst of ['differ', 'unreachable', 'checking', 'unknown'] as const) if (a === worst || b === worst) return worst;
  return 'agree';
}

// ─── Labels and choices ─────────────────────────────────────────────────────

/** The draft ids the labels name, in ballot order; null when one is not a draft's label or a draft is listed twice. */
export function draftIdsOf(labels: readonly string[]): number[] | null {
  const ids = labels.map(draftIdOfLabel);
  if (ids.length === 0 || ids.some((id) => id === null) || new Set(ids).size !== ids.length) return null;
  return ids as number[];
}

export type ChoiceProblem = 'unknown-draft' | 'repeated-draft' | 'not-whole' | 'over-budget';

/** Why one of the two ballots cannot be made from these choices, or null. */
export function choiceProblem(kind: BallotKind, choices: TwoBallotChoices, draftIds: number[], credits: number): ChoiceProblem | null {
  if (kind === 'quadratic') return quadraticProblem(choices.quadratic, credits, draftIds);
  if (choices.approval.some((id) => !draftIds.includes(id))) return 'unknown-draft';
  return new Set(choices.approval).size !== choices.approval.length ? 'repeated-draft' : null;
}

/** The ballot's numbers, one per label: 0 or 1 on the approval ballot, votes on the quadratic one. */
export const numbersFor = (kind: BallotKind, choices: TwoBallotChoices, draftIds: number[]): number[] =>
  draftIds.map((id) => (kind === 'approval' ? Number(choices.approval.includes(id)) : choices.quadratic[id] ?? 0));

/** Back from a ballot's numbers to draft ids: for receipts. Drafts with no votes are left out. */
export function choicesFrom(kind: BallotKind, numbers: readonly number[], draftIds: number[]): { approval: number[] } | { quadratic: Record<number, number> } {
  const chosen = draftIds.map((id, i) => [id, numbers[i] ?? 0] as const).filter(([, n]) => n > 0);
  return kind === 'approval' ? { approval: chosen.map(([id]) => id) } : { quadratic: Object.fromEntries(chosen) };
}

// ─── Sending ────────────────────────────────────────────────────────────────

/** What this device kept of a ballot it made; times in seconds, 0 for none. */
export interface KeptBallot {
  choices: readonly number[];
  sentAt: number;
  by: number;
  recorded: boolean;
}

/**
 * What Send does for one poll. `make`: no ballot yet. `send`: one was made and
 * no box took it; the same one goes again. `again`: the time the boxes
 * promised has passed, and a reading made after it does not show the ballot.
 * `sent`: nothing to do. `other-choices`: a ballot was made with other
 * choices; there is never a second one, so nothing is sent.
 */
export type SendPlan = 'make' | 'send' | 'again' | 'sent' | 'other-choices';

/** Whether a ballot already made holds exactly these choices. */
export const sameChoices = (kept: Pick<KeptBallot, 'choices'>, asked: readonly number[]): boolean =>
  kept.choices.length === asked.length && kept.choices.every((v, i) => v === asked[i]);

export function sendPlan(kept: KeptBallot | null, asked: readonly number[], readAt: number): SendPlan {
  if (!kept) return 'make';
  if (kept.recorded) return 'sent';
  const late = kept.by > 0 && readAt > kept.by;
  if (kept.sentAt > 0 && !late) return 'sent';
  if (!sameChoices(kept, asked)) return 'other-choices';
  return kept.sentAt > 0 ? 'again' : 'send';
}

/**
 * Whether a ballot sent is on the ledger, as far as a reading made at `readAt`
 * can say. `null` while it is not due: the boxes hand ballots in together, and
 * said by when (`by`; without a time of theirs, the close). `false` only when a
 * reading made after that does not show it.
 */
export const onLedger = (kept: KeptBallot, readAt: number, closesAt: number): boolean | null =>
  kept.recorded ? true : readAt > (kept.by > 0 ? kept.by : closesAt) ? false : null;

const RECEIPT_LABEL = 'gloki-pilot-receipt-1';

/**
 * A short code for a person's receipt. The ballot's commitment is public and
 * after the close its choices are too, so a hash of the commitment alone
 * would point anyone who sees the code at the ballot. `deviceKey` (random,
 * never leaves the browser) is hashed in with it: only this browser can work
 * the code out.
 */
export function receiptCodeOf(deviceKey: string, commitment: string): string {
  const digest = sha256(new TextEncoder().encode(`${RECEIPT_LABEL}\n${deviceKey}\n${commitment.toLowerCase()}`));
  return Array.from(digest.slice(0, 4), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

// ─── Result ─────────────────────────────────────────────────────────────────

/** A poll's count, however it was made. */
export interface PollCount {
  totals: number[];
  cast: number;
  counted: number;
  spoiled: number;
}

/**
 * The round's result from its counts. `comparison` is null while that poll is
 * not counted. A tie under the deciding method is broken by the comparison,
 * so while one is still being counted a tied result is not settled: null.
 */
export function roundResult(decides: BallotKind, draftIds: number[], deciding: PollCount, comparison: PollCount | null, eligible: number): RoundResult | null {
  const method = (kind: BallotKind, c: PollCount) => methodResult(kind, draftIds, c.totals, { cast: c.cast, counted: c.counted, spoiled: c.spoiled });
  const result = resultOf(method(decides, deciding), comparison ? method(otherKind(decides), comparison) : null, eligible);
  return !comparison && result.tie.tied.length > 0 ? null : result;
}
