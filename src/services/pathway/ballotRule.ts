// What goes on an issue's ballot (PLAN.md 5.5.3). Pure: no React, no reads.
//
// - `legacyBallot`: the ballot QVFlow builds today (main 715adbb, QVFlow.tsx
//   202-225), for every vote started without a vote plan, the running TEST vote
//   among them. Reviewed solutions only when any has a review, else all.
// - `ruleBallot`: the ballot of a vote started with a plan, by the rules in force
//   when it started (`VoteRules.needsBacker`).
// - `checkPlan`: what every app checks of a planned ballot once the vote has
//   started. Backings cannot change then (the contract's `solutionsOpen`), so a
//   solution that meets the rule and is not on the ballot was left off wrongly.
// - `tallyOnBallot`: a planned vote counts hearts for the solutions on its ballot
//   only; the contract takes hearts for any solution.
//
// Solutions, backings and the member list are inputs only: nothing here is
// stored, and the plan keeps ids of solutions, never anything about members.
import type { VotePlan, VoteRules } from '../../types/pathway';

/** Why a solution is not on a planned ballot. */
type LeftOffWhy = 'merged' | 'noBacker';

/** A planned ballot: what goes on it, in creation order, and what is left off and why. */
export interface BallotResult {
  ballot: string[];
  leftOff: { id: string; why: LeftOffWhy }[];
}

// ─── Today's ballot ────────────────────────────────────────────────────────

/** A solution as the vote's contract lists it (`get_proposals`, QVFlow's `qvProposals`). */
export interface LegacyVoteSolution {
  id: string;
  timestamp: string | number;
}

/** The same solution as the solutions' contract lists it (QVFlow's `approvalProposals`): only its reviews matter. */
export interface LegacyBoardSolution {
  expertReviews?: readonly unknown[];
}

export interface LegacyBallotInput {
  /** `get_proposals` of the vote's contract. On a real issue the issue itself. */
  voteSolutions: Readonly<Record<string, LegacyVoteSolution>>;
  /** `get_proposals` of the solutions' contract. On a real issue the same contract, so the same list. */
  boardSolutions: Readonly<Record<string, LegacyBoardSolution | undefined>>;
  /** The secret poll's labels, in poll order, when the issue votes by secret ballot (`sv.poll.labels`); else null. */
  pollLabels?: readonly string[] | null;
}

export interface LegacyBallot {
  /** The ballot, in ballot order. */
  ballot: string[];
  /** Every solution, by creation time. On an open ballot, `all.length > ballot.length` means some were left off for having no review. */
  all: string[];
}

/** Today's ballot, as QVFlow builds it at read time, by solution id. */
export function legacyBallot({ voteSolutions, boardSolutions, pollLabels = null }: LegacyBallotInput): LegacyBallot {
  // The same sort as QVFlow's, so ties keep the list's own order.
  const all = Object.values(voteSolutions)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .map((q) => q.id);
  const reviewed = all.filter((id) => (boardSolutions[id]?.expertReviews ?? []).length > 0);
  const open = reviewed.length > 0 ? reviewed : all;
  // A secret poll fixed its choices when it was opened: the ballot is those, in that order.
  const ballot = pollLabels ? pollLabels.flatMap((label) => all.filter((id) => id === label)) : open;
  return { ballot: [...ballot], all };
}

// ─── The rule ballot ───────────────────────────────────────────────────────

/** A solution as the rule needs it: `get_proposals` of the issue, as the adapter gives it. */
export interface RuleSolution {
  id: string;
  /** Its writer's agent id. */
  author: string;
  /** The co-authors its writer listed (agent ids). */
  coAuthors?: readonly string[];
  /** When it was added: ms, or anything `new Date()` reads. */
  timestamp: number | string;
  /** The solution it was combined into by an accepted merge suggestion, or null. */
  mergedInto?: string | null;
}

/** `get_approvals`: each backer's agent id, then the solutions they back (`true`). */
export type Backings = Readonly<Record<string, Readonly<Record<string, boolean>>>>;

export interface RuleBallotInput {
  /** Every solution of the issue: a list, or `get_proposals`' map. */
  solutions: Readonly<Record<string, RuleSolution>> | readonly RuleSolution[];
  backings: Backings;
  /** The community's members' agent ids. Read them fresh before computing a ballot. */
  members: readonly string[];
  /**
   * When each member joined (ms), if the caller knows it. With it, only members who had joined by
   * `asOf` count: a person who backed as a guest and joined later does not.
   */
  joinedAt?: Readonly<Record<string, number>>;
  /** With `joinedAt`: the moment membership is judged at (ms). `checkPlan` uses the plan's own time. */
  asOf?: number;
}

const same = (a: string): string => a.trim().toLowerCase();
const timeOf = (t: number | string): number => {
  const ms = new Date(t).getTime();
  return Number.isFinite(ms) ? ms : 0;
};
const NUMERIC = /^\d+$/;
function byId(a: string, b: string): number {
  if (NUMERIC.test(a) && NUMERIC.test(b)) return Number(a) - Number(b);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Solutions by creation time; ties (one block, one second) by id, which counts up. */
function inOrder(solutions: RuleBallotInput['solutions']): RuleSolution[] {
  const list: readonly RuleSolution[] = Array.isArray(solutions) ? solutions : Object.values(solutions);
  return [...list].sort((a, b) => timeOf(a.timestamp) - timeOf(b.timestamp) || byId(a.id, b.id));
}

/** The members who count, lower-cased. */
function countingMembers({ members, joinedAt, asOf }: RuleBallotInput): Set<string> {
  const joined = new Map(Object.entries(joinedAt ?? {}).map(([agent, at]) => [same(agent), at]));
  return new Set(
    members
      .map(same)
      .filter((agent) => agent && (asOf === undefined || !joinedAt || (joined.get(agent) ?? Infinity) <= asOf)),
  );
}

/** Whether a member other than the solution's writer and its listed co-authors backs it. */
function hasBacker(solution: RuleSolution, backings: Backings, members: Set<string>): boolean {
  const own = new Set([solution.author, ...(solution.coAuthors ?? [])].map(same));
  return Object.entries(backings).some(
    ([backer, backed]) => backed?.[solution.id] === true && members.has(same(backer)) && !own.has(same(backer)),
  );
}

/**
 * The ballot by the rule: every solution not combined into another, by creation time; with
 * `needsBacker`, only those backed by at least one member other than the writer and the
 * solution's listed co-authors.
 */
export function ruleBallot(input: RuleBallotInput, rules: Pick<VoteRules, 'needsBacker'>): BallotResult {
  const members = countingMembers(input);
  const out: BallotResult = { ballot: [], leftOff: [] };
  for (const solution of inOrder(input.solutions)) {
    if (solution.mergedInto) out.leftOff.push({ id: solution.id, why: 'merged' });
    else if (rules.needsBacker && !hasBacker(solution, input.backings, members)) out.leftOff.push({ id: solution.id, why: 'noBacker' });
    else out.ballot.push(solution.id);
  }
  return out;
}

/** Whether two ballots put the same solutions on, in the same order, and leave the same off for the same reasons. */
export function sameBallot(a: BallotResult, b: BallotResult): boolean {
  const key = (r: BallotResult) => JSON.stringify([r.ballot, r.leftOff.map((o) => [o.id, o.why])]);
  return key(a) === key(b);
}

export interface PlanCheck {
  /** True when no solution that meets the plan's rule is missing from its ballot. */
  ok: boolean;
  /** Solutions that meet the plan's rule now and are not on its ballot, in creation order. */
  missed: string[];
}

/**
 * Checks a planned ballot against the solutions and backings now, by the rules the plan
 * recorded. Flags a solution that meets the rule and is not on the ballot, whether the plan
 * lists it as left off or not at all. A solution on the ballot that no longer meets the rule is
 * not flagged: the contract still lets a writer accept a merge during the vote.
 */
export function checkPlan(plan: VotePlan, input: RuleBallotInput): PlanCheck {
  const asOf = input.asOf ?? Date.parse(plan.ballotAt ?? plan.setAt);
  const now = ruleBallot({ ...input, asOf }, plan.rules);
  const on = new Set(plan.ballot);
  const missed = now.ballot.filter((id) => !on.has(id));
  return { ok: missed.length === 0, missed };
}

// ─── The count ─────────────────────────────────────────────────────────────

/** `get_allocations`: each voter, then the credits (hearts squared) they gave each solution. */
export type Allocations = Readonly<Record<string, Readonly<Record<string, number>>>>;

export interface BallotTally {
  /** Hearts per solution on the ballot (the square roots of its credits, summed, as `get_results` counts). */
  totals: Record<string, number>;
  /** Ballots that gave hearts to a solution not on the ballot. Those hearts are not counted. */
  offBallotBallots: number;
  /** A members vote: ballots from people who are not on its list. They are not counted. Else 0. */
  notOnListBallots: number;
}

/** Only the ballots of `voters` (ids in any letter case). */
export function ballotsOf(allocations: Allocations, voters: readonly string[]): Allocations {
  const may = new Set(voters.map((id) => id.toLowerCase()));
  return Object.fromEntries(Object.entries(allocations).filter(([voter]) => may.has(voter.toLowerCase())));
}

/**
 * The count of a planned open vote: hearts for the solutions on its ballot only. Older votes count
 * as before. With `voters` (a members vote's list), a ballot from anyone else adds nothing and is
 * counted in `notOnListBallots`; without it every ballot counts, as it always did.
 */
export function tallyOnBallot(allocations: Allocations, ballot: readonly string[], voters?: readonly string[]): BallotTally {
  const on = new Set(ballot);
  const counted = voters ? ballotsOf(allocations, voters) : allocations;
  const totals: Record<string, number> = {};
  let offBallotBallots = 0;
  for (const given of Object.values(counted)) {
    let elsewhere = false;
    for (const [id, credits] of Object.entries(given ?? {})) {
      if (!(credits > 0)) continue;
      if (on.has(id)) totals[id] = (totals[id] ?? 0) + Math.sqrt(credits);
      else elsewhere = true;
    }
    if (elsewhere) offBallotBallots++;
  }
  return { totals, offBallotBallots, notOnListBallots: Object.keys(allocations).length - Object.keys(counted).length };
}

/**
 * How many of the people who may vote (`canVote`, ids in any letter case) have a ballot. A ballot
 * from anyone else (someone the community's rule does not let vote) is not counted: the box's
 * "Voted: {n} of {v}", ending a fixed vote early once everyone has voted, and the record of the
 * vote's end count only the people who could vote. Null while `canVote` is not known.
 */
export function votersAmong(allocations: Allocations, canVote: readonly string[] | null): number | null {
  if (!canVote) return null;
  const may = new Set(canVote.map((id) => id.toLowerCase()));
  return Object.keys(allocations).filter((voter) => may.has(voter.toLowerCase())).length;
}
