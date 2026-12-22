// Which writes to a real issue can change which of its reads (PLAN.md gate:
// under 10 reads a second at the node with three pages open).
//
// After any write to an issue, every screen that shows a part of it reads that
// part again: a moved closing time made each page read the ballot, the
// solutions and the causes too. An issue is one agreement in three contracts
// (GlokiEngageInitiative.sol): the root (words, stage, roles, seconds, causes,
// properties), Solutions and Decision (the open ballots and the backing). A
// write's event names its function (`selector`), so a read of one part can keep
// its answer through writes to the others (services/ibc.ts, `unchangedBy`).
//
// Only what the contract makes certain is listed:
// - Solutions and Decision keep their own state; no view of one reads the other's.
// - Their views read the root only for the pass (`set_up` sets it: every part
//   changes) and, for Decision's `get_config`, the stage (`set_stage` changes
//   the root and Decision's `get_config`, not Solutions, not the ballots or
//   the backings).
// - No root view reads Solutions or Decision.
// - Within the root, the discussion (comments and their votes) changes only by
//   its own writes, and the problem's seconds only by theirs: a move, a
//   property, a co-author leave both as they were. The overview (words, stage,
//   roles, tally, properties) is all the rest, and never the discussion.
// A write whose function is not listed here (another source, a function added
// later) changes every read, as before. The answer is the same for every
// reader: it depends on the writes seen, never on who wrote or what.
import { selectorOf } from '@ouripoupko/ibc';

/** The issue's three contracts, as the adapter (glokiEngageInitiative.ts) names them. */
export type IssuePart = 'root' | 'solutions' | 'decision';

/** The root's writes to its discussion: the causes, their replies, likes and agreements. */
export const COMMENT_WRITES = [
  'add_comment(string,uint256,string,string)',
  'delete_comment(uint256)',
  'like_comment(uint256)',
  'vote_comment(uint256,string)',
] as const;

/** The root's writes to the problem's seconds. */
export const SECOND_WRITES = ['upvote()', 'downvote()', 'remove_vote()'] as const;

/** The root's writes, but `set_up` and `set_stage`, which other parts read. */
export const ROOT_WRITES = [
  'enter(bytes32)',
  'set_details(string,string,string[],string[])',
  'endorse_expert(address)',
  'unendorse_expert(address)',
  'add_co_author(address)',
  'mark_merged_into(string)',
  'upvote()',
  'downvote()',
  'remove_vote()',
  'add_comment(string,uint256,string,string)',
  'delete_comment(uint256)',
  'like_comment(uint256)',
  'vote_comment(uint256,string)',
  'set_property(string,string)',
] as const;

/** The writes other parts' reads depend on: the pass (every part) and the stage (Decision's `get_config`). */
export const PASS_WRITE = 'set_up(bytes32,string,string,string[],string[])';
export const STAGE_WRITE = 'set_stage(string)';

export const SOLUTIONS_WRITES = [
  'add_proposal(string,string[],string[],string,string[],string)',
  'approve(uint256)',
  'withdraw_approval(uint256)',
  'request_expert_review(uint256)',
  'add_expert_review(uint256,string[],string,string,string,string)',
  'suggest_proposal_merge(uint256,uint256)',
  'decide_merge_suggestion(uint256,uint256,string)',
  'add_impact_assessment(uint256,string,string,string,string,string,string,string)',
] as const;

export const DECISION_WRITES = [
  'allocate(uint256[],uint256[])',
  'stake(uint256,string,string)',
  'update_stake(string,string)',
  'withdraw_stake()',
] as const;

const selectors = (signatures: readonly string[]): ReadonlySet<string> => new Set(signatures.map((s) => selectorOf(s)));
const without = (list: readonly string[], left: readonly string[]): string[] => list.filter((w) => !left.includes(w));

const UNCHANGED_BY: Record<IssuePart, ReadonlySet<string>> = {
  root: selectors([...SOLUTIONS_WRITES, ...DECISION_WRITES]),
  solutions: selectors([...ROOT_WRITES, STAGE_WRITE, ...DECISION_WRITES]),
  decision: selectors([...ROOT_WRITES, ...SOLUTIONS_WRITES]),
};

const OTHER_PARTS = [...SOLUTIONS_WRITES, ...DECISION_WRITES];
const DISCUSSION = selectors([...without(ROOT_WRITES, COMMENT_WRITES), STAGE_WRITE, ...OTHER_PARTS]);
const SECONDS = selectors([...without(ROOT_WRITES, SECOND_WRITES), STAGE_WRITE, ...OTHER_PARTS]);
// `enter` only lets a member act: no view but `has_entered` reads it.
const OVERVIEW = selectors([...COMMENT_WRITES, 'enter(bytes32)', ...OTHER_PARTS]);
const BALLOTS = selectors([...ROOT_WRITES, STAGE_WRITE, ...SOLUTIONS_WRITES]);

/** Views (the Solidity functions the adapter calls) that fewer writes can change than the rest of their part. */
const BY_VIEW: Record<string, { part: IssuePart; unchangedBy: ReadonlySet<string> }> = {
  get_discussion: { part: 'root', unchangedBy: DISCUSSION },
  get_comments: { part: 'root', unchangedBy: DISCUSSION },
  get_comment_votes: { part: 'root', unchangedBy: DISCUSSION },
  get_votes: { part: 'root', unchangedBy: SECONDS },
  get_my_vote: { part: 'root', unchangedBy: SECONDS },
  get_overview: { part: 'root', unchangedBy: OVERVIEW },
  get_details: { part: 'root', unchangedBy: OVERVIEW },
  get_roles: { part: 'root', unchangedBy: OVERVIEW },
  get_tally: { part: 'root', unchangedBy: OVERVIEW },
  get_properties: { part: 'root', unchangedBy: OVERVIEW },
  get_stage: { part: 'root', unchangedBy: OVERVIEW },
  get_allocations: { part: 'decision', unchangedBy: BALLOTS },
  get_my_allocation: { part: 'decision', unchangedBy: BALLOTS },
  get_stakes: { part: 'decision', unchangedBy: BALLOTS },
  get_my_stake: { part: 'decision', unchangedBy: BALLOTS },
};

/**
 * The selectors of the writes that cannot change a read of `part`: of its
 * view `method` when given (the Solidity function's name), else of any view
 * of the part.
 */
export function unchangedBy(part: IssuePart, method?: string): ReadonlySet<string> {
  const view = method !== undefined && Object.hasOwn(BY_VIEW, method) ? BY_VIEW[method] : null;
  return view && view.part === part ? view.unchangedBy : UNCHANGED_BY[part];
}
