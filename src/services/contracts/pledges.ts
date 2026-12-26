// Pledges, their updates and their changes, sent (services/pathway/pledges.ts has
// their shape and says what counts): comments of the issue, each with a category
// of its own. Read with the issue's comments. Works on both data layers (api.ts).
import { addComment } from '../../components/collaboration/flows/discussion/discussionApi';
import { PLEDGE, PLEDGE_CHANGE, PLEDGE_UPDATE, type PledgeCategory } from '../pathway/pledges';
import { setProperty } from './issueNews';
import { ensureStagePart } from './stagePart';

/** Sends one comment, and throws unless the answer says it was written: a form must never say "sent" when nothing was. */
async function send(serverUrl: string, publicKey: string, issueId: string, value: string, parentId: string | null, category: PledgeCategory): Promise<void> {
  const contractId = await ensureStagePart(serverUrl, publicKey, issueId, 'discussionContractId');
  const answer: unknown = await addComment(serverUrl, publicKey, contractId, value, parentId, category);
  // The demo layer answers a refusal instead of throwing, and nothing when it wrote nothing.
  const refusal = answer && typeof answer === 'object' ? (answer as { error?: unknown }).error : undefined;
  if (typeof refusal === 'string') throw new Error(refusal);
  if (!answer) throw new Error('Nothing was written');
}

/** `value`: what `newPledge` made. */
export function sendPledge(serverUrl: string, publicKey: string, issueId: string, value: string): Promise<void> {
  return send(serverUrl, publicKey, issueId, value, null, PLEDGE);
}

/** `value`: what `newUpdate` made. */
export function sendPledgeUpdate(serverUrl: string, publicKey: string, issueId: string, pledgeId: string, value: string): Promise<void> {
  return send(serverUrl, publicKey, issueId, value, pledgeId, PLEDGE_UPDATE);
}

/** `value`: what `newChange` made. */
export function sendPledgeChange(serverUrl: string, publicKey: string, issueId: string, pledgeId: string, value: string): Promise<void> {
  return send(serverUrl, publicKey, issueId, value, pledgeId, PLEDGE_CHANGE);
}

/** Saves the aim or the review day (`newAim`, `newReviewDate` in services/pathway/resultDates.ts). Authors only, by the contract. */
export function saveIssueProperty(serverUrl: string, publicKey: string, issueId: string, key: string, value: string): Promise<void> {
  return setProperty(serverUrl, publicKey, issueId, key, value);
}
