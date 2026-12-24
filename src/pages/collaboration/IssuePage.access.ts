// Before the issue page reads anything of a real issue: where the issue is
// kept, and whether this person may read it (PLAN.md 5.2 W1-A).
//
// 1. The community first (`communityAccess`, from the person's own copy). A
//    person whose node holds the community takes the issue's host from the
//    community's own list of issues, and only when the community does not list
//    it from the link. The community's reader pass goes only to an issue the
//    community lists (`issuePass`), whatever the link says.
// 2. A person whose node does not hold the community (not a member) has only
//    the link. The issue itself says, without a pass, whether it belongs to a
//    members-only community: then the page shows the members-only screen and
//    reads nothing more. Otherwise they read it like anyone may read an open
//    community's issue.
// Nothing here joins or enters anything.
import { contractRead } from '../../services/api';
import { communityAccess, getCommunityDetails, getInitiativeRefs } from '../../services/contracts/glokiEngageCommunity';
import { registerInitiativeHost } from '../../services/contracts/glokiEngageInitiative';
import { errorKind } from '../../services/errorText';
import type { IMethod } from '../../services/interfaces';

export interface IssueHost {
  server: string;
  agent: string;
}

export type IssueAccess =
  /** The page may read the issue, at `host`. */
  | {
      kind: 'open';
      host: IssueHost;
      /** The person's node holds the community (a member, or once one). */
      holdsCommunity: boolean;
      membersOnly: boolean;
      /** The community's name as its public copy gave it, for a person who does not hold it. */
      communityName?: string;
    }
  /** The issue belongs to a members-only community this person is not a member of. */
  | { kind: 'membersOnly' }
  /** Nowhere to read it: the link names no node and the community does not list it, or the node has no such issue. */
  | { kind: 'missing' }
  /** A node did not answer: nobody knows yet. */
  | { kind: 'unreachable'; error: unknown };

/** The host a link names, when it names one (`_` stands for none). */
export function linkHost(server: string | undefined, agent: string | undefined): IssueHost | null {
  if (!server || !agent || agent === '_' || !/^https?:\/\//.test(server)) return null;
  return { server, agent };
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

// Asked once per person, community, issue and link while the app is open, as
// long as the person's node holds the community. An answer that was not one (a
// node that did not answer) is asked again, and so is every answer given to a
// person whose node does not hold it (members-only, missing, or open as a
// visitor): they may be let in or join while the app is open, and the next
// visit to the issue must see it. A read on its way is shared all the same.
const resolved = new Map<string, Promise<IssueAccess>>();

/** The answer may change while the app is open (membership, a node that did not answer): not kept. */
const mayChange = (answer: IssueAccess): boolean => answer.kind !== 'open' || !answer.holdsCommunity;

/** Whether an issue says it belongs to a members-only community. Issues from before the choice do not say: open. */
async function issueIsMembersOnly(issueId: string): Promise<boolean> {
  try {
    const answer = await contractRead({
      serverUrl: '',
      publicKey: '',
      contractId: issueId,
      method: { name: 'is_members_only', values: {} } as IMethod,
    });
    return answer === true;
  } catch (err) {
    if (/unknown method/i.test(err instanceof Error ? err.message : String(err))) return false;
    throw err;
  }
}

async function resolve(communityId: string, issueId: string, link: IssueHost | null): Promise<IssueAccess> {
  let held: { membersOnly: boolean } | null = null;
  try {
    held = await communityAccess(communityId);
  } catch (err) {
    // Not held, or a members-only community that does not answer this person: the link is all there is.
    // Anything else (no answer, signed out) says nothing yet.
    const kind = errorKind(err);
    if (kind !== 'notFound' && kind !== 'refused' && kind !== 'generic') return { kind: 'unreachable', error: err };
  }

  if (held) {
    let listed: IssueHost | null = null;
    try {
      const ref = (await getInitiativeRefs(communityId)).find((r) => same(r.contract, issueId));
      if (ref) listed = { server: ref.address, agent: ref.agent };
    } catch (err) {
      if (!link) return errorKind(err) === 'network' ? { kind: 'unreachable', error: err } : { kind: 'missing' };
    }
    const host = listed ?? link;
    if (!host) return { kind: 'missing' };
    registerInitiativeHost(issueId, host.server, host.agent, communityId);
    return { kind: 'open', host, holdsCommunity: true, membersOnly: held.membersOnly };
  }

  if (!link) return { kind: 'missing' };
  registerInitiativeHost(issueId, link.server, link.agent, communityId);
  try {
    if (await issueIsMembersOnly(issueId)) return { kind: 'membersOnly' };
  } catch (err) {
    const kind = errorKind(err);
    if (kind === 'notFound' || kind === 'refused' || /no public contract/i.test(err instanceof Error ? err.message : '')) {
      return { kind: 'missing' };
    }
    return { kind: 'unreachable', error: err };
  }
  // An open community answers visitors: its name, from the same node. No name is no harm.
  const details = await getCommunityDetails({ contractId: communityId, host: link }).catch(() => null);
  return { kind: 'open', host: link, holdsCommunity: false, membersOnly: false, communityName: details?.name || undefined };
}

/**
 * Where to read a real issue and whether this person may (see the top of this
 * file). Registers the issue's host before it answers 'open'. Real layer only.
 */
export function issueAccess(
  reader: string,
  communityId: string,
  issueId: string,
  link: IssueHost | null,
): Promise<IssueAccess> {
  const key = [reader, communityId, issueId, link?.server ?? '_', link?.agent ?? '_'].join(' ').toLowerCase();
  let known = resolved.get(key);
  if (!known) {
    known = resolve(communityId, issueId, link).then((answer) => {
      if (mayChange(answer)) resolved.delete(key);
      return answer;
    });
    resolved.set(key, known);
  }
  return known;
}
