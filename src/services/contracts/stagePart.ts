// The contract that holds one part of an issue, made when it is missing.
//
// A real issue holds every part itself. A demo issue has one contract per part,
// deployed when a page first opens that part (the shared mode of
// flows/shared/useFlowContract.ts), so an issue someone walked to its result in
// the demo may have no part for comments or for agreeing yet. Only a write calls
// this: a read of a part that is not there finds nothing, and must not make one.
import { contractWrite, deployContract } from '../api';
import { isDemoDataMode } from '../dataMode';
import type { IMethod } from '../interfaces';
import { normalizeStageContract, resolveInitiativeStageContract } from './initiative';

type StagePartKey = 'discussionContractId' | 'convictionContractId';

/** The names the flows deploy these parts under (DiscussionFlow.tsx; the conviction part's control was removed, its name stays for old issues). */
const PARTS: Record<StagePartKey, { name: string; file: string }> = {
  discussionContractId: { name: 'discussion', file: 'discussion_contract.py' },
  convictionContractId: { name: 'conviction_staking', file: 'conviction_contract.py' },
};

/** The id to write to for this part of the issue. Throws when it could not be made. */
export async function ensureStagePart(serverUrl: string, publicKey: string, issueId: string, key: StagePartKey): Promise<string> {
  if (!isDemoDataMode()) return issueId;
  const there = await resolveInitiativeStageContract(serverUrl, publicKey, issueId, key);
  if (there) return there.contractId;

  const { name, file } = PARTS[key];
  const made = await deployContract({ serverUrl, publicKey, name: `${name}_${issueId}`, contract: file, code: '' });
  const id = (made as { id?: string } | null)?.id;
  if (!id) throw new Error('This part of the issue could not be set up');
  // The first registration wins: the answer names the part everyone uses, which may not be ours.
  const registered = await contractWrite({
    serverUrl,
    publicKey,
    contractId: issueId,
    method: { name: 'register_stage_contract', values: { stage_key: key, contract_id: id, address: serverUrl, agent: publicKey } } as IMethod,
  });
  const part = normalizeStageContract(registered);
  if (!part) throw new Error('This part of the issue could not be set up');
  return part.contractId;
}
