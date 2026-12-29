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
import { SetUpStopped, keepMadeBallot } from './contracts/ballotSetup.ts';
import { saveSecretClose } from './contracts/issuePlan';
import { VOTE_PLAN_PROPERTY, parseVotePlan } from './pathway/plan';

const TITLE_LENGTH = 200;
/** What a members-only issue's ballot is called: its own line stays with its members. */
const MEMBERS_ONLY_TITLE = 'Vote';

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
 * it was. A ballot the issue already has is never replaced, and the plan's
 * closing time is the poll's before the link is stored.
 */
export async function startSecretVote(serverUrl: string, publicKey: string, setup: Omit<SecretVoteSetup, 'title'>): Promise<BallotLink> {
  const read = (name: string) => contractRead({ serverUrl, publicKey, contractId: setup.initiativeId, method: { name, values: {} } as IMethod });
  // The ballot carries the issue's own line as its question, as the issue's
  // contract does. Not for a members-only issue: a ballot is public, for the
  // ballot boxes and the count, and would show the line to anyone who has its
  // address. If the issue cannot say which it is, nothing is set up.
  const membersOnly = await read('is_members_only').then(
    (answer) => answer === true,
    (err) => {
      if (/unknown method/i.test(err instanceof Error ? err.message : '')) return false; // an issue from before the choice
      throw err;
    },
  );
  const details = membersOnly ? null : ((await read('get_details')) as { description?: string } | null);
  const title = membersOnly ? MEMBERS_ONLY_TITLE : (details?.description ?? '').slice(0, TITLE_LENGTH) || setup.initiativeId;
  const now = () => read('get_properties') as Promise<Record<string, string> | null>;
  if ((await now())?.[SECRET_BALLOT_PROPERTY]) throw alreadySetUp(setup.initiativeId, publicKey);
  const link = await setUpSecretVote({ ...setup, title }, serverUrl);
  setup.onStep?.('linking');
  // Setting up took a while, and another author, or another tab, may have been at work: the issue is read again.
  const properties = await now();
  if (properties?.[SECRET_BALLOT_PROPERTY]) throw alreadySetUp(setup.initiativeId, publicKey);
  const plan = parseVotePlan(properties?.[VOTE_PLAN_PROPERTY]);
  if (plan.kind === 'unreadable') throw new Error('The issue\'s vote plan could not be read');
  if (plan.kind === 'plan') {
    if (plan.plan.mode !== 'secret') throw new SetUpStopped('nowOpen', 'This vote was made an open vote meanwhile');
    if (plan.plan.ballot.length !== setup.labels.length || plan.plan.ballot.some((id, i) => id !== setup.labels[i])) {
      throw new SetUpStopped('changed', 'The solutions on the ballot changed while the secret vote was being set up');
    }
  }
  // Someone may have voted in the open, and their ballot must not be set aside.
  const open = (await read('get_allocations')) as Record<string, unknown> | null;
  if (open && Object.keys(open).length > 0) throw new SetUpStopped('votedFirst', 'Someone voted in the open while the secret vote was being set up');
  // The issue turns to its result at the plan's time: it has to be the poll's.
  if (plan.kind === 'plan' && Math.floor(Date.parse(plan.plan.closesAt ?? '') / 1000) !== setup.closesAt) {
    await saveSecretClose(serverUrl, publicKey, setup.initiativeId, new Date(setup.closesAt * 1000).toISOString());
  }
  try {
    await contractWrite({
      serverUrl, publicKey, contractId: setup.initiativeId,
      method: { name: 'set_property', values: { key: SECRET_BALLOT_PROPERTY, value: JSON.stringify(link) } } as IMethod,
    });
  } catch (err) {
    // The answer may be what was lost, not the write: the issue says which ballot it has.
    const value = await now().then((p) => p?.[SECRET_BALLOT_PROPERTY], () => undefined);
    if (value && value !== JSON.stringify(link)) throw alreadySetUp(setup.initiativeId, publicKey);
    if (!value) throw err;
  }
  keepMadeBallot(setup.initiativeId, publicKey, null);
  rememberIssueBallot(setup.initiativeId, link);
  return link;
}

/** The issue has its secret ballot: what this organizer's set-up made besides it is of no use. */
function alreadySetUp(initiativeId: string, agent: string): SetUpStopped {
  keepMadeBallot(initiativeId, agent, null);
  return new SetUpStopped('alreadySetUp', 'This issue already has its secret ballot');
}
