// The link between an issue and its secret ballot, as the screens use it:
// reading it, and (for the issue's authors) storing it. The ballot itself is
// in services/contracts/secretBallot.ts. Real issues only: the demo layer
// has no secret vote.
import { contractRead, contractWrite } from './api';
import { isDemoDataMode } from './dataMode';
import type { IMethod } from './interfaces';
import {
  SECRET_BALLOT_PROPERTY,
  issueBallotLink,
  rememberIssueBallot,
  secretVoteAvailable,
  setUpSecretVote,
  type BallotLink,
  type SecretVoteSetup,
} from './contracts/secretBallot';

const TITLE_LENGTH = 200;

/** Whether a secret vote can be set up on this page: the build knows ballot boxes, and the page shows real data. */
export const secretVoteOffered = (): boolean => secretVoteAvailable() && !isDemoDataMode();

/**
 * How an issue votes: `open` (no secret ballot), its ballot's link, or
 * `unusable`: the issue says it votes in secret, and this app cannot use what
 * it points to (a build without ballot boxes, or a link it cannot read). An
 * unusable link never means an open vote.
 */
export async function secretVoteLinkOf(serverUrl: string, publicKey: string, initiativeId: string): Promise<BallotLink | 'open' | 'unusable'> {
  if (isDemoDataMode()) return 'open';
  const properties = (await contractRead({
    serverUrl, publicKey, contractId: initiativeId,
    method: { name: 'get_properties', values: {} } as IMethod,
  })) as Record<string, string> | null;
  return issueBallotLink(initiativeId, properties?.[SECRET_BALLOT_PROPERTY], secretVoteAvailable());
}

/**
 * Sets up a secret vote for an issue and points the issue at it. Only the
 * issue's authors can: the last step writes the issue's own contract. The
 * link is stored last, so a setup that stopped half-way leaves the issue as
 * it was.
 */
export async function startSecretVote(serverUrl: string, publicKey: string, setup: Omit<SecretVoteSetup, 'title'>): Promise<BallotLink> {
  const read = (name: string) => contractRead({ serverUrl, publicKey, contractId: setup.initiativeId, method: { name, values: {} } as IMethod });
  const details = (await read('get_details')) as { description?: string } | null;
  // The ballot carries the issue's own line as its question, as the issue's contract does.
  const title = (details?.description ?? '').slice(0, TITLE_LENGTH) || setup.initiativeId;
  const link = await setUpSecretVote({ ...setup, title }, serverUrl);
  setup.onStep?.('linking');
  // Setting up took a while: someone may have voted in the open meanwhile, and their ballot must not be set aside.
  const open = (await read('get_allocations')) as Record<string, unknown> | null;
  if (open && Object.keys(open).length > 0) throw new Error('Someone voted in the open while the secret vote was being set up');
  await contractWrite({
    serverUrl, publicKey, contractId: setup.initiativeId,
    method: { name: 'set_property', values: { key: SECRET_BALLOT_PROPERTY, value: JSON.stringify(link) } } as IMethod,
  });
  rememberIssueBallot(setup.initiativeId, link);
  return link;
}
