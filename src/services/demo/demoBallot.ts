// A demo issue keeps its solutions in one contract and its ballot in another; a real issue holds
// both itself. When a demo issue moves to its vote, the solutions its ballot does not have yet (the
// ones added by hand) are copied over with their ids, so the vote can be cast on them. A demo issue
// started by hand has no ballot contract before that: it is made here.
import { coded } from '../errorText';
import type { IMethod } from '../interfaces';
import { resultIsOut } from '../pathway/plan';
import { newDemoId, registerDemoContract } from './demoRegistry';
import { approvalRead, type Proposal } from './demoContracts/approval';
import { initiativeRead, initiativeWrite } from './demoContracts/initiative';
import { addMissingProposals, initQV } from './demoContracts/qv';

const ask = (name: string, values: Record<string, unknown> = {}): IMethod => ({ name, values }) as IMethod;

function partOf(issueId: string, key: string): string | null {
  const part = initiativeRead(issueId, ask('get_stage_contract', { stage_key: key }), '') as { contractId?: string } | null;
  return part?.contractId ?? null;
}

/** Called when a write moved `issueId` to its vote (demoRouter.ts); the seeding fills its own ballots. */
export function fillDemoBallot(issueId: string, caller: string): void {
  const board = partOf(issueId, 'proposalsContractId');
  if (!board) return;
  const solutions = Object.values((approvalRead(board, ask('get_proposals'), caller) ?? {}) as Record<string, Proposal>);
  let ballot = partOf(issueId, 'voteContractId');
  if (!ballot) {
    ballot = newDemoId('stage');
    registerDemoContract({ id: ballot, name: `qv_${issueId}`, contract: 'qv_contract.py', parentId: issueId, createdAt: Date.now() });
    initQV(ballot, caller);
    initiativeWrite(issueId, ask('register_stage_contract', { stage_key: 'voteContractId', contract_id: ballot, address: '', agent: caller }), caller);
  }
  addMissingProposals(ballot, solutions);
}

/**
 * As the issue adapter does on the network (glokiEngageInitiative.ts, `allocate`): no open ballot is taken
 * after a kept closing time, also when no timer fired at the close (a phone that slept through it).
 */
export function refuseLateBallot(issueId: string | undefined): void {
  if (!issueId) return;
  const properties = (initiativeRead(issueId, ask('get_properties'), '') ?? {}) as Record<string, string>;
  if (resultIsOut(properties, 'vote')) throw coded('Voting has closed', 'too-late');
}
