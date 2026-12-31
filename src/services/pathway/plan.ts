// An issue's plans (PLAN.md 1.1 row 6, 5.5.3): three issue properties, written
// with the issue's silent `set_property`, read from `get_properties`. Pure: no
// React, no reads (services/contracts/issuePlan.ts reads and writes them).
//
// - `vote_plan` (VotePlan): the vote's record, written when the vote starts:
//   mode, the rules in force, closing time, who set it and when, the frozen
//   ballot and what was left off, and the later closing times. It counts only
//   while the issue is in Vote or Mandate, and only for the move it was
//   written for (`planOnRecord`): one left by a failed move is rewritten on the
//   next try, and if the issue reached the Vote another way (an older app) it
//   stops counting a day after it was written. It names no member. A vote of
//   every member (`v: 2`) also holds how many members there were when it started, and
//   how many of them had just joined; `v: 1` is a vote of verified members, for good
//   (who may vote: services/pathway/voters.ts), and says how many could vote then (`couldVote`),
//   for the result alone.
// - `stage_plan` (StagePlanV1): an advisory date for Causes or Solutions. It
//   counts only while its step is the issue's step, and never touches `vote_plan`.
// - `stage_log` (StageLogEntry[]): when the issue moved on, and by whom; the
//   entry for `mandate` carries the vote's counts (counts only, never names).
//
// The contract checks none of this: any author can rewrite a property at any
// time, silently. What is checked here is what every honest app agrees to read.
import type { StageLogEntry, StagePlanV1, Step, VoteChange, VotePlan, VotePlanV1, VotePlanV2, VoteRules } from '../../types/pathway';
import type { BallotResult } from './ballotRule.ts';
import { VOTE_MIN_HOURS } from './decisions.ts';
import { voteNow } from './voteClock.ts';

export const VOTE_PLAN_PROPERTY = 'vote_plan';
export const STAGE_PLAN_PROPERTY = 'stage_plan';
export const STAGE_LOG_PROPERTY = 'stage_log';

const STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
/** The steps a vote plan counts in. */
const PLANNED_VOTE_STEPS: readonly Step[] = ['vote', 'mandate'];
/** The steps a mover may give a planned date (Causes, Solutions). */
const PLANNABLE_STEPS: readonly Step[] = ['discussion', 'proposals'];

const MAX_IDS = 1000;
const MAX_CHANGES = 200;
const MAX_LOG = 200;
const MAX_LISTED = 100_000;
const HOUR = 60 * 60 * 1000;
/** The issue's link to its secret ballot (services/contracts/secretBallot.ts SECRET_BALLOT_PROPERTY). */
const BALLOT_LINK_PROPERTY = 'secret_ballot';
/**
 * How long a plan counts while its move is not on record: the move (with a passkey) and its
 * record come after the plan is written, and a record that failed can be saved again.
 */
export const PLAN_UNRECORDED_MS = 24 * HOUR;

// ─── Checks of single values ───────────────────────────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const isTime = (v: unknown): v is string => typeof v === 'string' && ISO.test(v) && Number.isFinite(Date.parse(v));
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
/** A solution or agent id: a short string with no control characters. */
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 200 && !CONTROL.test(v);
const isStep = (v: unknown): v is Step => typeof v === 'string' && (STEPS as readonly string[]).includes(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const ms = (time: string): number => Date.parse(time);

function parseJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function rulesOf(v: unknown): VoteRules | null {
  if (!isObj(v)) return null;
  const { needsBacker, close, resultsAfterVoting } = v;
  if (typeof needsBacker !== 'boolean' || typeof resultsAfterVoting !== 'boolean') return null;
  if (close !== 'fixed' && close !== 'advisory') return null;
  return { needsBacker, close, resultsAfterVoting };
}

function changeOf(v: unknown): VoteChange | null {
  if (!isObj(v) || !isTime(v.at) || !isId(v.by) || !isTime(v.closesAt)) return null;
  return { at: v.at, by: v.by, closesAt: v.closesAt };
}

function idsOf(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > MAX_IDS || !v.every(isId)) return null;
  return new Set(v).size === v.length ? [...v] : null;
}

// ─── vote_plan ─────────────────────────────────────────────────────────────

/** What an issue's `vote_plan` says: nothing, a plan, or a value this app cannot read. */
export type VotePlanRead = { kind: 'none' } | { kind: 'plan'; plan: VotePlan } | { kind: 'unreadable' };

const NONE: VotePlanRead = { kind: 'none' };
const UNREADABLE: VotePlanRead = { kind: 'unreadable' };

/** Who may vote, as a `v: 2` value says it, or null when it does not say it right. */
function listOf(v: Obj): Pick<VotePlanV2, 'who' | 'listed' | 'recent'> | null {
  if (v.who !== 'members' || !isCount(v.listed) || v.listed < 1 || v.listed > MAX_LISTED) return null;
  if (v.recent === undefined) return { who: 'members', listed: v.listed };
  return isCount(v.recent) && v.recent <= v.listed ? { who: 'members', listed: v.listed, recent: v.recent } : null;
}

/**
 * The plan in a value, as a clean copy holding only its version's fields (anything else a value
 * carries is dropped, so nothing else is ever written back), or null when it is not one.
 */
function votePlanOf(v: unknown): VotePlan | null {
  if (!isObj(v) || (v.v !== 1 && v.v !== 2)) return null;
  const list = v.v === 2 ? listOf(v) : null;
  if (v.v === 2 && !list) return null;
  const rules = rulesOf(v.rules);
  if (!rules || (v.mode !== 'open' && v.mode !== 'secret')) return null;
  if (v.closesAt !== null && !isTime(v.closesAt)) return null;
  // A fixed close needs its time.
  if (rules.close === 'fixed' && v.closesAt === null) return null;
  if (!isTime(v.setAt) || !isId(v.setBy)) return null;
  if (v.ballotAt !== undefined && !isTime(v.ballotAt)) return null;
  const ballot = idsOf(v.ballot);
  if (!ballot || !Array.isArray(v.leftOff) || v.leftOff.length > MAX_IDS) return null;
  const leftOff: VotePlan['leftOff'] = [];
  const seen = new Set(ballot);
  for (const o of v.leftOff) {
    if (!isObj(o) || !isId(o.id) || seen.has(o.id) || (o.why !== 'merged' && o.why !== 'noBacker')) return null;
    seen.add(o.id);
    leftOff.push({ id: o.id, why: o.why });
  }
  if (!Array.isArray(v.changes) || v.changes.length > MAX_CHANGES) return null;
  const changes = v.changes.map(changeOf);
  if (changes.some((c) => c === null)) return null;
  const plan: VotePlanV1 = {
    v: 1,
    mode: v.mode,
    rules,
    closesAt: v.closesAt,
    setAt: v.setAt,
    setBy: v.setBy,
    ballot,
    leftOff,
    ...(v.ballotAt !== undefined ? { ballotAt: v.ballotAt } : {}),
    changes: changes as VoteChange[],
  };
  if (list) return { ...plan, v: 2, ...list };
  // Only a record: a count that cannot be read is dropped, and never makes the vote unreadable.
  return isCount(v.couldVote) && v.couldVote <= MAX_LISTED ? { ...plan, couldVote: v.couldVote } : plan;
}

/** Reads a `vote_plan` value (the property's string), whatever the issue's step. */
export function parseVotePlan(raw: unknown): VotePlanRead {
  if (raw === undefined || raw === null || raw === '') return NONE;
  const plan = votePlanOf(parseJson(raw));
  return plan ? { kind: 'plan', plan } : UNREADABLE;
}

type Properties = Readonly<Record<string, string>> | null | undefined;

/** The issue points to its secret ballot: the set-up was finished. */
function ballotLinked(properties: Properties): boolean {
  const link = properties?.[BALLOT_LINK_PROPERTY];
  return typeof link === 'string' && link.trim() !== '';
}

/**
 * The move to the Vote that `plan` was written for is on record: the stage log holds a move to
 * Vote (or Mandate) made at or after the plan was written, or the plan or the issue was changed
 * at the Vote by an app that reads plans (the ballot checked after the move, a closing time
 * moved, the secret ballot linked).
 */
export function planOnRecord(plan: VotePlan, properties: Properties): boolean {
  if (plan.ballotAt || plan.changes.length > 0) return true;
  if (ballotLinked(properties)) return true;
  const setAt = ms(plan.setAt);
  return parseStageLog(properties?.[STAGE_LOG_PROPERTY]).some((e) => (e.stage === 'vote' || e.stage === 'mandate') && ms(e.at) >= setAt);
}

/**
 * Whether a plan counts at the Vote. A secret plan always counts: time never turns a vote planned
 * secret into an open one (a device's clock may be wrong, and the set-up may simply be late); a
 * secret plan stuck without its ballot is finished by an author ("Finish setting up the secret
 * vote"). An open plan counts when on record, or when written less than PLAN_UNRECORDED_MS before
 * `now`; one that is neither is stale (written by a try whose move failed, while the issue reached
 * the Vote another way), and the vote goes on as one without a plan rather than take a closing
 * time from the failed try. A members vote's plan (`v: 2`) always counts too: "no plan" would mean
 * that only verified members may vote.
 */
function planCounts(plan: VotePlan, properties: Properties, now: number): boolean {
  if (plan.mode === 'secret' || plan.v === 2) return true;
  return planOnRecord(plan, properties) || now - ms(plan.setAt) < PLAN_UNRECORDED_MS;
}

/**
 * The vote plan that counts for an issue: none unless the issue is in Vote or Mandate, and none
 * when it is an open plan gone stale (`planCounts`; a secret or a members plan never goes stale). An issue in Vote with no plan votes as before
 * (`legacyBallot`, today's tally, no closing time). `now` in ms (the corrected clock by default, voteClock.ts).
 */
export function votePlanFor(properties: Properties, stage: Step | null | undefined, now: number = voteNow()): VotePlanRead {
  if (!stage || !PLANNED_VOTE_STEPS.includes(stage)) return NONE;
  const read = parseVotePlan(properties?.[VOTE_PLAN_PROPERTY]);
  return read.kind === 'plan' && !planCounts(read.plan, properties, now) ? NONE : read;
}

/**
 * The mode a `vote_plan` value names, read leniently: any JSON object with `mode` "secret" or
 * "open", whatever else it holds or lacks (a later version, a damaged value). For the guard that
 * refuses an open ballot while a secret vote is being set up: it errs toward secret.
 */
export function plannedMode(raw: unknown): 'open' | 'secret' | null {
  const v = parseJson(raw);
  return isObj(v) && (v.mode === 'open' || v.mode === 'secret') ? v.mode : null;
}

/**
 * The issue's `vote_plan` names a secret vote that counts, for the guards that refuse an open
 * ballot while a secret vote is set up: read leniently (a value this app cannot read in full
 * but that names "secret" counts). A secret plan never goes stale (`planCounts`).
 */
export function plannedSecret(properties: Properties, now: number = voteNow()): boolean {
  const raw = properties?.[VOTE_PLAN_PROPERTY];
  if (plannedMode(raw) !== 'secret') return false;
  const read = parseVotePlan(raw);
  return read.kind !== 'plan' || planCounts(read.plan, properties, now);
}

/** The property value for a plan. Throws on a value that is not a VotePlan (a bug in the caller). */
export function votePlanValue(plan: VotePlan): string {
  const clean = votePlanOf(plan);
  if (!clean) throw new Error('Not a valid vote plan');
  return JSON.stringify(clean);
}

export type MakeVotePlanRefusal = 'emptyBallot' | 'noClose' | 'tooSoon' | 'closeBeforeStart';

export interface MakeVotePlanInput {
  mode: 'open' | 'secret';
  /** The rules in force now (`voteRules()`): the vote keeps them whatever changes later. */
  rules: VoteRules;
  /** ISO time. Required with a fixed close, at least VOTE_MIN_HOURS after `setAt`; optional when advisory. */
  closesAt: string | null;
  /** ISO time the plan is written. */
  setAt: string;
  /** The mover's agent id. */
  setBy: string;
  /** `ruleBallot(…, rules)`. */
  ballot: BallotResult;
  /** Who may vote (`whoAtStart`). Left out: verified members, and the plan is a `v: 1` one. */
  who?: 'verified' | 'members';
  /** A members vote: how many members the community's list holds now. */
  listed?: number;
  /** A members vote: how many of them joined in the 7 days before now, when that is known. */
  recent?: number;
  /** A vote of verified members: how many can vote now (`useVoters` ids), when that is known. */
  couldVote?: number;
}

/** A new vote plan, or why the vote cannot start with it. A vote with nothing on its ballot never starts. */
export function makeVotePlan(input: MakeVotePlanInput): { ok: true; plan: VotePlan } | { ok: false; why: MakeVotePlanRefusal } {
  const { who = 'verified', listed, recent, couldVote, mode, rules, closesAt, setAt, setBy, ballot } = input;
  if (ballot.ballot.length === 0) return { ok: false, why: 'emptyBallot' };
  if (rules.close === 'fixed') {
    if (!closesAt) return { ok: false, why: 'noClose' };
    if (ms(closesAt) - ms(setAt) < VOTE_MIN_HOURS * HOUR) return { ok: false, why: 'tooSoon' };
  } else if (closesAt && ms(closesAt) <= ms(setAt)) {
    return { ok: false, why: 'closeBeforeStart' };
  }
  const plan: VotePlanV1 = {
    v: 1,
    mode,
    rules: { ...rules },
    closesAt,
    setAt,
    setBy,
    ballot: [...ballot.ballot],
    leftOff: ballot.leftOff.map((o) => ({ ...o })),
    changes: [],
  };
  if (who === 'members') {
    const members = votePlanOf({ ...plan, v: 2, who, listed, ...(recent !== undefined ? { recent } : {}) });
    if (!members) throw new Error('Not a valid vote plan');
    return { ok: true, plan: members };
  }
  const verified = votePlanOf({ ...plan, ...(couldVote !== undefined ? { couldVote } : {}) });
  if (!verified) throw new Error('Not a valid vote plan');
  return { ok: true, plan: verified };
}

/**
 * The ballot computed again after the stage moved, written once (`ballotAt`): backings could
 * change between the plan's write and the move, never after it.
 */
export function withBallot(plan: VotePlan, ballot: BallotResult, at: string): { ok: true; plan: VotePlan } | { ok: false; why: 'alreadyRewritten' } {
  if (plan.ballotAt) return { ok: false, why: 'alreadyRewritten' };
  return { ok: true, plan: { ...plan, ballot: [...ballot.ballot], leftOff: ballot.leftOff.map((o) => ({ ...o })), ballotAt: at } };
}

/** A secret plan made open: the set-up failed because someone voted openly before the secret ballot was ready. */
export function asOpenVote(plan: VotePlan): VotePlan {
  return plan.mode === 'open' ? plan : { ...plan, mode: 'open' };
}

/**
 * A secret plan's closing time, chosen again by an author before the secret ballot is set up (the
 * set-up card). Nobody can vote before then, so the time may move either way; once the ballot is
 * made its poll holds the time for good, and the caller must not write this any more.
 */
export function withSecretClose(plan: VotePlan, closesAt: string): { ok: true; plan: VotePlan } | { ok: false; why: 'notSecret' | 'notATime' } {
  if (plan.mode !== 'secret') return { ok: false, why: 'notSecret' };
  if (!isTime(closesAt)) return { ok: false, why: 'notATime' };
  return { ok: true, plan: { ...plan, closesAt } };
}

/**
 * The closing changes that hold, in order: a fixed close of an open vote only, each later than
 * the close before it and made before that close had passed. Any other entry (an earlier time,
 * a reopened vote) is not read.
 */
function heldChanges(plan: VotePlan): VoteChange[] {
  if (plan.rules.close !== 'fixed' || plan.mode !== 'open' || !plan.closesAt) return [];
  const held: VoteChange[] = [];
  let close = ms(plan.closesAt);
  for (const change of plan.changes) {
    if (ms(change.at) < close && ms(change.closesAt) > close) {
      held.push(change);
      close = ms(change.closesAt);
    }
  }
  return held;
}

/** When the vote closes now: the plan's time, moved by the changes that hold. Null when no time was set. */
export function closingTime(plan: VotePlan): string | null {
  return heldChanges(plan).at(-1)?.closesAt ?? plan.closesAt;
}

/** The last change of the closing time that holds, for "Closing time moved to {date} by {name}.". */
export function lastChange(plan: VotePlan): VoteChange | null {
  return heldChanges(plan).at(-1) ?? null;
}

/** Whether a planned vote's closing time has passed. False when no time was set. */
export function hasClosed(plan: VotePlan, now: number = voteNow()): boolean {
  const close = closingTime(plan);
  return close !== null && now >= ms(close);
}

/**
 * The closing time a vote is held to, or null. A vote planned as secret has none until its ballot is linked:
 * nobody can have voted, and an author can still set it up with a new time, or make it open.
 */
function keptClose(plan: VotePlan, properties: Properties): string | null {
  if (plan.mode === 'secret') return ballotLinked(properties) ? closingTime(plan) : null;
  return plan.rules.close === 'fixed' ? closingTime(plan) : null;
}

/**
 * The result shows by itself (Eston, 27 Dec 2026: "the vote went through and I published the
 * results, seems like that step should be automatic"). An issue whose vote closes at a time that is
 * kept, a secret vote or an open one with a fixed closing time, is at its Result for every reader
 * once that time has passed: nobody has to publish it. The ledger's stage stays "vote" (moving it is
 * a signed step that always asks for a passkey); every reader of the app shows "mandate" instead.
 * A vote with no closing time, or one only planned to close then, still ends when a mover ends it; a
 * secret one that was never set up stays at the Vote (`keptClose`).
 */
export function resultIsOut(properties: Properties, stage: Step | null | undefined, now: number = voteNow()): boolean {
  if (stage !== 'vote') return false;
  const read = votePlanFor(properties, stage, now);
  if (read.kind !== 'plan') return false;
  return keptClose(read.plan, properties) !== null && hasClosed(read.plan, now);
}

/** The step an issue shows: its ledger stage, or its Result once the vote's kept closing time has passed. */
export function shownStage<S extends string | null | undefined>(stage: S, properties: Properties, now: number = voteNow()): S | 'mandate' {
  return stage === 'vote' && resultIsOut(properties, 'vote', now) ? 'mandate' : stage;
}

/** When a vote's result will show by itself (its kept closing time), or null when it will not. */
export function resultDueAt(properties: Properties, stage: Step | null | undefined, now: number = voteNow()): string | null {
  if (stage !== 'vote') return null;
  const read = votePlanFor(properties, stage, now);
  return read.kind === 'plan' ? keptClose(read.plan, properties) : null;
}

/** The longest the ballots of a closed secret vote can still be opened (24 hours from the poll's round, which comes just after the close). */
const COUNT_ENDS_MS = 25 * HOUR;
/**
 * How long after the close a list says the ballots are being counted. They can be opened from the poll's round,
 * a minute after the close (SEAL_MARGIN_SECONDS), and a box looks for polls to count every 15 seconds
 * (tools/ballot-box/box.mjs TICK_MS), so a count is normally out within two or three minutes. A slow node is allowed for.
 */
const COUNTING_MS = 10 * 60_000;

/**
 * Until when the ballots of a secret vote that shows its Result may still be being opened, or null. The
 * issue does not say when its count is out, so until then a list, which reads nothing more to find out,
 * uses words that are true before the count and after it.
 */
export function countDueBy(properties: Properties, shown: Step | null | undefined, now: number = voteNow()): string | null {
  if (shown !== 'mandate') return null;
  const read = votePlanFor(properties, 'vote', now);
  if (read.kind !== 'plan' || read.plan.mode !== 'secret') return null;
  const close = keptClose(read.plan, properties);
  const by = close === null ? null : ms(close) + COUNT_ENDS_MS;
  return by !== null && now < by ? new Date(by).toISOString() : null;
}

/** Until when a list says that the ballots are being counted, from `countDueBy`'s time. After it the count is probably out, and the list cannot know. */
export const countingUntil = (countBy: string): string => new Date(ms(countBy) - COUNT_ENDS_MS + COUNTING_MS).toISOString();

export type ExtendRefusal = 'notFixed' | 'secret' | 'noClose' | 'closed' | 'notLater';

/**
 * Moves a fixed close of an open vote later: appended to `changes`, the first time kept.
 * Never earlier, never after it has passed, never for a secret vote (its poll's time is fixed).
 */
export function extendClose(plan: VotePlan, change: VoteChange): { ok: true; plan: VotePlan } | { ok: false; why: ExtendRefusal } {
  if (plan.rules.close !== 'fixed') return { ok: false, why: 'notFixed' };
  if (plan.mode !== 'open') return { ok: false, why: 'secret' };
  const close = closingTime(plan);
  if (!close) return { ok: false, why: 'noClose' };
  if (!isTime(change.at) || ms(change.at) >= ms(close)) return { ok: false, why: 'closed' };
  if (!isTime(change.closesAt) || ms(change.closesAt) <= ms(close)) return { ok: false, why: 'notLater' };
  if (plan.changes.length >= MAX_CHANGES) return { ok: false, why: 'notLater' };
  return { ok: true, plan: { ...plan, changes: [...plan.changes, { at: change.at, by: change.by, closesAt: change.closesAt }] } };
}

// ─── stage_plan ────────────────────────────────────────────────────────────

/** A `stage_plan` value, or null when there is none or it cannot be read (it is only advice). */
export function parseStagePlan(raw: unknown): StagePlanV1 | null {
  const v = parseJson(raw);
  if (!isObj(v) || v.v !== 1 || !isStep(v.stage) || !PLANNABLE_STEPS.includes(v.stage)) return null;
  if (v.until !== null && !isTime(v.until)) return null;
  return { v: 1, stage: v.stage, until: v.until };
}

/** The planned date that counts: only while its step is the issue's step. */
export function stagePlanFor(properties: Readonly<Record<string, string>> | null | undefined, stage: Step | null | undefined): StagePlanV1 | null {
  const plan = parseStagePlan(properties?.[STAGE_PLAN_PROPERTY]);
  return plan && plan.stage === stage ? plan : null;
}

/** "Planned: {date}" for the box (ProgressInput.plannedUntil): the date that counts now, or null. */
export function plannedUntil(properties: Readonly<Record<string, string>> | null | undefined, stage: Step | null | undefined): string | null {
  return stagePlanFor(properties, stage)?.until ?? null;
}

/** A planned date for Causes or Solutions; `until` null takes the date away. Throws for another step. */
export function makeStagePlan(stage: Step, until: string | null): StagePlanV1 {
  if (!PLANNABLE_STEPS.includes(stage)) throw new Error('Only Causes and Solutions take a planned date');
  if (until !== null && !isTime(until)) throw new Error('Not a time');
  return { v: 1, stage, until };
}

export function stagePlanValue(plan: StagePlanV1): string {
  return JSON.stringify(makeStagePlan(plan.stage, plan.until));
}

// ─── stage_log ─────────────────────────────────────────────────────────────

const ENDINGS = ['atClose', 'allVoted', 'byMover'] as const;

function logEntryOf(v: unknown): StageLogEntry | null {
  if (!isObj(v) || !isStep(v.stage) || !isTime(v.at) || !isId(v.by)) return null;
  const entry: StageLogEntry = { stage: v.stage, at: v.at, by: v.by };
  for (const field of ['eligible', 'voters', 'nonVerifiedBallots', 'offBallotBallots', 'notOnListBallots', 'members'] as const) {
    const value = v[field];
    if (value === undefined) continue;
    if (!isCount(value)) return null;
    entry[field] = value;
  }
  if (v.ended !== undefined) {
    if (!(ENDINGS as readonly unknown[]).includes(v.ended)) return null;
    entry.ended = v.ended as StageLogEntry['ended'];
  }
  return entry;
}

/** A `stage_log` value: its readable entries, in order. An entry that cannot be read is left out. */
export function parseStageLog(raw: unknown): StageLogEntry[] {
  const v = parseJson(raw);
  if (!Array.isArray(v)) return [];
  return v.map(logEntryOf).filter((e): e is StageLogEntry => e !== null);
}

/** The log with one more entry (the oldest dropped past MAX_LOG). Throws on an entry that is not one. */
export function withLogEntry(log: readonly StageLogEntry[], entry: StageLogEntry): StageLogEntry[] {
  const clean = logEntryOf(entry);
  if (!clean) throw new Error('Not a valid stage log entry');
  return [...log, clean].slice(-MAX_LOG);
}

export function stageLogValue(log: readonly StageLogEntry[]): string {
  return JSON.stringify(log.map(logEntryOf).filter((e): e is StageLogEntry => e !== null));
}

/** The last entry for a step: when (and by whom) the issue last moved to it. */
export function logEntryFor(log: readonly StageLogEntry[], stage: Step): StageLogEntry | null {
  for (let i = log.length - 1; i >= 0; i--) if (log[i].stage === stage) return log[i];
  return null;
}
