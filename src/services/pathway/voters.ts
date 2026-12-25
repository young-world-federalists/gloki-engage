// Who may vote in an issue's vote (council plan, December 2026, decision 1).
// Pure: no React, no reads. Every screen, count and check that asks "who may
// vote" goes through here (the hook is hooks/useVoters.ts).
//
// - In a members-only community every member may vote, on issues created at or
//   after MEMBERS_VOTE_FROM. Everywhere else verified members may, as before.
// - The rule is fixed when the vote starts, in its plan (`vote_plan`, plan.ts):
//   `v: 2` is a members vote; `v: 1`, and a vote with no plan, is a vote of
//   verified members, for good.
// - A members vote's list is frozen by position, not by a clock. A community's
//   member list only grows and keeps its order (GlokiEngageCommunity.sol:
//   `_enroll` pushes, nothing removes), so the plan holds how many members there
//   were (`listed`), and the voters are the first that many. Never sort that list.
//   A device whose copy is shorter knows it is behind: it names nobody.
import type { StageLogEntry } from '../../types/pathway';
import { ballotsOf, tallyOnBallot, votersAmong, type Allocations } from './ballotRule.ts';
import { MEMBERS_VOTE_FROM } from './decisions.ts';
import type { VotePlanRead } from './plan.ts';

export type VoteWho = 'verified' | 'members';

/** The issue belongs to the time of the members rule: created at or after `from`. False when its time is not known. */
export function sinceMembersVote(createdAt: string | null, from: string = MEMBERS_VOTE_FROM): boolean {
  return createdAt !== null && Date.parse(createdAt) >= Date.parse(from);
}

/** The rule a vote started now would get. null: not known, the vote must not start. */
export function whoAtStart(input: {
  /** A page of the demo layer (`isDemoDataMode()`). */
  demo: boolean;
  /** null: the community's kind could not be read. */
  membersOnly: boolean | null;
  /** `IssueDetails.createdAt`. */
  issueCreatedAt: string | null;
  /** MEMBERS_VOTE_FROM by default. */
  from?: string;
}): VoteWho | null {
  const { demo, membersOnly, issueCreatedAt, from } = input;
  if (demo) return 'verified';
  if (membersOnly === null) return null;
  return membersOnly && sinceMembersVote(issueCreatedAt, from) ? 'members' : 'verified';
}

/** The rule a vote's plan records. null for a plan this app cannot read. */
export function whoOf(read: VotePlanRead): VoteWho | null {
  if (read.kind === 'unreadable') return null;
  return read.kind === 'plan' && read.plan.v === 2 ? 'members' : 'verified';
}

/** The people who may vote, in the community's order, or null when not known. */
export function votersOf(input: {
  who: VoteWho;
  /** The `v: 2` plan's count. */
  listed: number | null;
  /** The community's list, in its own order. */
  members: readonly string[] | null;
  isVerified: (agent: string) => boolean;
  trustKnown: (agent: string) => boolean;
}): string[] | null {
  const { who, listed, members, isVerified, trustKnown } = input;
  if (!members) return null;
  if (who === 'members') return listed === null || members.length < listed ? null : members.slice(0, listed);
  // A list made while answers are missing would leave people out.
  return members.every((m) => trustKnown(m)) ? members.filter((m) => isVerified(m)) : null;
}

/** Whether `agent` is among `ids`, in any letter case. */
export function isAmong(ids: readonly string[] | null, agent: string | null | undefined): boolean {
  const me = agent?.toLowerCase();
  return !!me && !!ids && ids.some((id) => id.toLowerCase() === me);
}

/** Joined this long before a vote's start counts as recent: the life of an invitation. */
export const RECENT_DAYS = 7;

/**
 * How many of `listed` (the members a vote starts with) joined in the 7 days before `now` (ms).
 * null when one of them has no join time: a count from some of them would say too little.
 */
export function recentAmong(listed: readonly string[], times: readonly { agent: string; at: number }[], now: number): number | null {
  const joined = new Map(times.map((m) => [m.agent.toLowerCase(), m.at]));
  let n = 0;
  for (const member of listed) {
    const at = joined.get(member.toLowerCase());
    if (at === undefined || !Number.isFinite(at) || at <= 0) return null;
    if (at > now - RECENT_DAYS * 86_400_000) n++;
  }
  return n;
}

export type EndCounts = Pick<StageLogEntry, 'eligible' | 'voters' | 'nonVerifiedBallots' | 'offBallotBallots' | 'notOnListBallots'>;

/**
 * The counts an open vote's end is recorded with (`stage_log`, counts only). A members vote: how
 * many were on its list, how many of them voted, and the ballots from anyone else, which are not
 * counted. A vote of verified members: as before. A count that is not known is left out.
 */
export function endCounts(input: {
  read: VotePlanRead;
  /** `votersOf`: the people who may vote. */
  ids: readonly string[] | null;
  allocations: Allocations | null;
  isVerified: (agent: string) => boolean;
  trustKnown: (agent: string) => boolean;
}): EndCounts {
  const { read, ids, allocations, isVerified, trustKnown } = input;
  const plan = read.kind === 'plan' ? read.plan : null;
  if (plan?.v === 2) {
    const out: EndCounts = { eligible: plan.listed };
    if (!allocations || !ids) return out;
    const tally = tallyOnBallot(allocations, plan.ballot, ids);
    out.voters = votersAmong(allocations, ids) ?? 0;
    out.offBallotBallots = tally.offBallotBallots;
    out.notOnListBallots = tally.notOnListBallots;
    return out;
  }
  const out: EndCounts = {};
  if (ids) out.eligible = ids.length;
  if (allocations) {
    // Of the people who could vote (as `eligible`); every ballot when they are not known. The
    // non-verified count is taken from the same people, so it never exceeds `voters`.
    const voters = Object.keys(ids ? ballotsOf(allocations, ids) : allocations);
    out.voters = voters.length;
    if (voters.every((v) => trustKnown(v))) out.nonVerifiedBallots = voters.filter((v) => !isVerified(v)).length;
    if (plan) out.offBallotBallots = tallyOnBallot(allocations, plan.ballot).offBallotBallots;
  }
  return out;
}
