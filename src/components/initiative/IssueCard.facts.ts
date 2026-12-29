// What a feed card says about an issue, worked out from what it read (W1-H).
// Pure: no reads, no React. The card's reads are in IssueCard.counts.ts.
//   node --test src/components/initiative/IssueCard.facts.test.ts
import type { Msg, Step } from '../../types/pathway';
import { voteRules } from '../../services/pathway/decisions.ts';
import { hasClosed, plannedMode, VOTE_PLAN_PROPERTY, type VotePlanRead } from '../../services/pathway/plan.ts';
import { isPledgeCategory } from '../../services/pathway/pledges.ts';
import { BOX } from '../../services/pathway/progressMessages.ts';
import { SHORT_STEPS, shortStepNumber } from '../../services/pathway/shortPath.ts';
import { voteNow } from '../../services/pathway/voteClock.ts';

export const STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];

/** A stage as the lists hold it ('_unknown' after a failed read, nothing before) as a step, or null. */
export const stepOf = (value: unknown): Step | null =>
  typeof value === 'string' && (STEPS as readonly string[]).includes(value) ? (value as Step) : null;

/** "step {n} of 5": 1 for Problem, 5 for Mandate. */
export const stepNumber = (step: Step): number => STEPS.indexOf(step) + 1;

/** The steps whose count is read on its own; Problem's (its seconds) comes with the overview. */
export type CountedStep = Exclude<Step, 'problem'>;

export interface CardCount {
  /** Causes, solutions, people who voted, or people who back the mandate. */
  n: number;
  /** At an open vote: whether the reader is among the voters. Null for the other steps. */
  mine: boolean | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
const sameId = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * The count in one read's answer, in the shapes both layers give:
 * - Causes, `get_comments`: the causes are the comments that answer nothing (replies are talk), not deleted, and not
 *   pledges. The demo answers an array.
 * - Solutions, `get_proposals`: every solution added.
 * - Vote, `get_allocations`: one entry per person who sent an open ballot, by their id.
 * - Mandate, `get_total_conviction`: `count`, the people who back it.
 * Null when the answer is not in that shape.
 */
export function countIn(step: CountedStep, raw: unknown, reader: string): CardCount | null {
  if (step === 'discussion' && Array.isArray(raw)) return countIn(step, { ...(raw as unknown[]) }, reader);
  if (!isObj(raw)) return null;
  switch (step) {
    case 'discussion': {
      const roots = Object.values(raw).filter((c) => isObj(c) && !c.parentId && !c.deleted && !isPledgeCategory(c.category));
      return { n: roots.length, mine: null };
    }
    case 'proposals':
      return { n: Object.values(raw).filter(isObj).length, mine: null };
    case 'vote': {
      const voters = Object.keys(raw);
      return { n: voters.length, mine: !!reader && voters.some((id) => sameId(id, reader)) };
    }
    case 'mandate': {
      const n = Number(raw.count);
      return Number.isFinite(n) && n >= 0 ? { n, mine: null } : null;
    }
  }
}

/**
 * Whether the issue votes by secret ballot: its ballot's link says so (`ballot`
 * is what `issueBallotLink` in services/contracts/secretBallot.ts answered;
 * anything but 'open' counts, an unusable link too), or its vote plan names
 * secret (read leniently: it errs toward secret).
 */
export function votesInSecret(ballot: unknown, properties: Readonly<Record<string, string>>): boolean {
  return ballot !== 'open' || plannedMode(properties[VOTE_PLAN_PROPERTY]) === 'secret';
}

/**
 * The line under the card of an open vote the reader has voted in (R9):
 * "You voted. See the results so far." while the vote is open and its rules
 * show results after voting; "You voted." once it has closed, when the rules
 * do not, or when the plan cannot be read. A vote without a plan keeps
 * today's rules (`voteRules('C')`: results are not tied to voting).
 */
export function afterVoteMsg(plan: VotePlanRead, now: number): Msg {
  if (plan.kind === 'unreadable') return BOX.voteYouVoted();
  const rules = plan.kind === 'plan' ? plan.plan.rules : voteRules('C');
  const closed = plan.kind === 'plan' && hasClosed(plan.plan, now);
  return !closed && rules.resultsAfterVoting ? BOX.voteYouVotedResults() : BOX.voteYouVoted();
}

/** {@link afterVoteMsg} at this moment. */
export const afterVoteNow = (plan: VotePlanRead): Msg => afterVoteMsg(plan, voteNow());

/** The step line of a card: its number, and one bar per step (true: done, or the step it is at). */
export interface CardSteps {
  /** "step {n} of 3" or "of 5"; null when there is no number to say (a short issue's result, or steps not known). */
  number: number | null;
  /** Empty when it is not known how many steps the issue has. */
  bars: boolean[];
}

/**
 * `short`: true for a short issue (three steps, all behind it at the result),
 * false for five, null when the issue's properties could not be read: five
 * steps are never guessed.
 */
export function cardSteps(stage: Step, short: boolean | null): CardSteps {
  if (short === null) return { number: null, bars: [] };
  if (!short) return { number: stepNumber(stage), bars: STEPS.map((s) => stepNumber(s) <= stepNumber(stage)) };
  const number = shortStepNumber(stage);
  return { number, bars: SHORT_STEPS.map((_, i) => number === null || i < number) };
}
