// Whether a secret vote of a community is running: asked before a member
// replaces their ballot paper. Real layer only.
import { getInitiativeRefs } from './contracts/glokiEngageCommunity';
import { registerInitiativeHost } from './contracts/glokiEngageInitiative';
import { hostedContract } from './contractHosts';
import { SECRET_BALLOT_PROPERTY, issueBallotLink, readSecretBallot, secretVoteAvailable, type BallotLink } from './contracts/secretBallot';
import { parseLink } from './pilot/real/twoBallotsCore';
import { voteNow } from './pathway/voteClock';

/** A pilot round's own link; its two polls close together, so one is enough. */
const PILOT_BALLOT_PROPERTY = 'pilot_ballot';

function ballotsOf(issue: string, properties: Record<string, string>): BallotLink[] {
  const own = issueBallotLink(issue, properties[SECRET_BALLOT_PROPERTY], secretVoteAvailable());
  const round = parseLink(properties[PILOT_BALLOT_PROPERTY]);
  return [
    ...(typeof own === 'string' ? [] : [own]),
    ...(round ? [{ contract: round.contract, server: round.server, agent: round.agent, poll: round.deciding }] : []),
  ];
}

/**
 * Whether any issue or round of the community has a secret vote that still
 * takes ballots. A voter list is fixed when its vote opens, and each device
 * counts, as the others a ballot stands among, only the members who still hold
 * the paper on it (`crowdOf`). So a paper replaced meanwhile makes that number
 * smaller for everyone, and under three nobody can vote.
 *
 * An issue whose node does not answer is passed over: one that is gone for
 * good must not stop its community from ever replacing a paper.
 */
export async function secretVoteOpenIn(communityId: string): Promise<boolean> {
  const refs = await getInitiativeRefs(communityId);
  const open = await Promise.all(refs.map(async ({ address, agent, contract }) => {
    try {
      registerInitiativeHost(contract, address, agent, communityId);
      const properties = (await hostedContract(contract)?.read({ name: 'get_properties' })) as Record<string, string> | null | undefined;
      const states = await Promise.all(ballotsOf(contract, properties ?? {}).map((link) => readSecretBallot(link)));
      return states.some(({ poll }) => !!poll && voteNow() / 1000 < poll.closesAt);
    } catch (err) {
      console.warn('Could not tell whether an issue has an open secret vote:', err);
      return false;
    }
  }));
  return open.includes(true);
}
