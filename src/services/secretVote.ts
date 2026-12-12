// The link between an issue and its secret ballot, as the screens use it:
// reading it, and (for the issue's authors) storing it. The ballot itself is
// in services/contracts/secretBallot.ts. Real issues only: the demo layer
// has no secret vote.
import { contractRead, contractWrite } from './api';
import { isDemoDataMode } from './dataMode';
import type { IMethod } from './interfaces';
import {
  SECRET_BALLOT_PROPERTY,
  parseBallotLink,
  secretVoteAvailable,
  setUpSecretVote,
  type BallotLink,
  type SecretVoteSetup,
} from './contracts/secretBallot';

const TITLE_LENGTH = 200;

/** Whether a secret vote can be offered on this page: the build knows ballot boxes, and the page shows real data. */
export const secretVoteOffered = (): boolean => secretVoteAvailable() && !isDemoDataMode();

/** The issue's link to its secret ballot, or null when it votes in the open. */
export async function secretVoteLinkOf(serverUrl: string, publicKey: string, initiativeId: string): Promise<BallotLink | null> {
  if (!secretVoteOffered()) return null;
  const properties = (await contractRead({
    serverUrl, publicKey, contractId: initiativeId,
    method: { name: 'get_properties', values: {} } as IMethod,
  })) as Record<string, string> | null;
  return parseBallotLink(properties?.[SECRET_BALLOT_PROPERTY]);
}

/**
 * Sets up a secret vote for an issue and points the issue at it. Only the
 * issue's authors can: the last step writes the issue's own contract. The
 * link is stored last, so a setup that stopped half-way leaves the issue as
 * it was.
 */
export async function startSecretVote(serverUrl: string, publicKey: string, setup: Omit<SecretVoteSetup, 'title'>): Promise<BallotLink> {
  const details = (await contractRead({
    serverUrl, publicKey, contractId: setup.initiativeId,
    method: { name: 'get_details', values: {} } as IMethod,
  })) as { description?: string } | null;
  // The ballot carries the issue's own line as its question, as the issue's contract does.
  const title = (details?.description ?? '').slice(0, TITLE_LENGTH) || setup.initiativeId;
  const link = await setUpSecretVote({ ...setup, title }, serverUrl);
  setup.onStep?.('linking');
  await contractWrite({
    serverUrl, publicKey, contractId: setup.initiativeId,
    method: { name: 'set_property', values: { key: SECRET_BALLOT_PROPERTY, value: JSON.stringify(link) } } as IMethod,
  });
  return link;
}
