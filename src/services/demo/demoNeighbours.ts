// In the demo nobody else is there, so an issue the person starts would wait for good: at Problem for
// others to say it matters, and at the vote for a backer of their solution (a writer's own backing does
// not put it on the ballot). Some of the community's invented members answer, written to the
// demo contracts as the seeding writes them. demoRouter.ts calls this for writes the app makes; the
// seeding writes to the contracts itself, so seeded content is untouched.
// A new issue is answered a few minutes after it was started, because its text can be edited only until
// someone answers. No timer waits for that: the next read of its votes writes the answers that are due.
import type { IMethod } from '../interfaces';
import { getDemoContract, newDemoId, registerDemoContract, type DemoContractMeta } from './demoRegistry';
import { approvalWrite, initApproval } from './demoContracts/approval';
import { communityRead } from './demoContracts/community';
import { initiativeRead, initiativeWrite } from './demoContracts/initiative';
import { initProblemVote, problemVoteWrite } from './demoContracts/problemVote';
import { getPersona } from './fixtures/identity';

/** Backers of each solution on an issue the person started. */
const BACKERS = 2;

/** How long after its start a new issue gets its answers (docs/SHORT_PATHWAY.md names it). */
export const ANSWER_AFTER_MS = 3 * 60_000;

const ask = (name: string, values: Record<string, unknown> = {}): IMethod => ({ name, values }) as IMethod;

/** The community's invented members, and how many members there are in all. */
function membersOf(communityId: string): { invented: string[]; all: number } {
  const all = Object.keys((communityRead(communityId, ask('get_members'), '') ?? {}) as Record<string, unknown>);
  return { invented: all.filter((key) => getPersona(key)), all: all.length };
}

/** The issue's part under `key`, made and registered here when it has none, as the app would on first use. */
function part(issueId: string, key: string, contract: string, caller: string, init: (id: string) => void): string {
  const there = initiativeRead(issueId, ask('get_stage_contract', { stage_key: key }), caller) as { contractId?: string } | null;
  if (there?.contractId) return there.contractId;
  const id = newDemoId('stage');
  registerDemoContract({ id, name: `${contract.replace('_contract.py', '')}_${issueId}`, contract, parentId: issueId, createdAt: Date.now() });
  init(id);
  initiativeWrite(issueId, ask('register_stage_contract', { stage_key: key, contract_id: id, address: '', agent: caller }), caller);
  return id;
}

/**
 * An issue was put on its community's list: in a few minutes some members say it matters
 * (answerWhenDue). Its solutions contract is made now too, so that it is known to
 * belong to this issue when a solution is added.
 */
export function answerNewIssue(communityId: string, issueId: string, caller: string): void {
  // The app deploys an issue without saying where it belongs; said here, so its solutions find the members.
  const issue = getDemoContract(issueId);
  if (!issue) return;
  registerDemoContract({ ...issue, parentId: communityId });
  const votes = part(issueId, 'problemVoteContractId', 'problem_vote_contract.py', caller, (id) => initProblemVote(id));
  part(issueId, 'proposalsContractId', 'approval_contract.py', caller, (id) => initApproval(id));
  const meta = getDemoContract(votes);
  if (meta) registerDemoContract({ ...meta, parentId: issueId, answersAt: Date.now() + ANSWER_AFTER_MS });
}

/**
 * Called before an issue's votes are read or written: once it is time, half the members say it matters,
 * which is what a five-step issue needs (a short one needs fewer).
 */
export function answerWhenDue(votes: DemoContractMeta): void {
  if (votes.answersAt === undefined || Date.now() < votes.answersAt) return;
  const communityId = votes.parentId ? getDemoContract(votes.parentId)?.parentId : undefined;
  const { answersAt: _due, ...answered } = votes;
  void _due;
  registerDemoContract(answered);
  if (!communityId) return;
  const { invented, all } = membersOf(communityId);
  for (const person of invented.slice(0, Math.ceil(all / 2))) problemVoteWrite(votes.id, ask('upvote'), person);
}

/** A solution was added: on an issue the writer started, a few members back it. */
export function backNewSolution(boardId: string, solutionId: string, caller: string): void {
  const issueId = getDemoContract(boardId)?.parentId;
  const communityId = issueId ? getDemoContract(issueId)?.parentId : undefined;
  if (!issueId || !communityId) return;
  const details = initiativeRead(issueId, ask('get_details'), caller) as { author?: string } | null;
  if (details?.author !== caller) return;
  for (const person of membersOf(communityId).invented.slice(0, BACKERS)) {
    approvalWrite(boardId, ask('approve', { proposal_id: solutionId }), person);
  }
}
