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
// "Could not find out" is an answer of its own ('unreachable', with a way to try
// again), never "not a member": a node that answered with an error page, a copy
// still catching up after a join, a list that did not arrive or does not hold a
// new issue yet. The pass is never sent on such a guess.
// Nothing here joins or enters anything.
import { contractRead } from '../../services/api';
import { NO_PASS, communityAccess, getInitiativeRefs, issuePass, openCommunityAt, type OpenCommunity } from '../../services/contracts/glokiEngageCommunity';
import { registerInitiativeHost } from '../../services/contracts/glokiEngageInitiative';
import { errorKind } from '../../services/errorText';
import { myContracts } from '../../services/ibc';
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
      /**
       * An open community the person does not hold, as its public copy at `host` showed it: what
       * joining it there needs. Left out when that copy did not answer.
       */
      visitor?: OpenCommunity;
    }
  /** The issue belongs to a members-only community this person is not a member of. */
  | { kind: 'membersOnly' }
  /** Nowhere to read it: the link names no node and the community does not list it, or the node has no such issue. */
  | { kind: 'missing' }
  /** A node did not answer, or the person's own copy cannot say yet: nobody knows. */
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

/** Whether a failed read says that the node has no such issue. */
const isNotThere = (err: unknown): boolean =>
  ['notFound', 'refused'].includes(errorKind(err)) || /no public contract/i.test(err instanceof Error ? err.message : '');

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

/**
 * An issue a members-only community does not list, at the node a link names:
 * why the page cannot read it, or null when it can (the person has just made
 * it, or it is open to anyone). It gets no pass on the link's word, so when it
 * asks for one it is either new, and this copy of the list does not hold it
 * yet, or another community's: nobody knows, and the page offers to try again.
 */
async function notListed(communityId: string, issueId: string, host: IssueHost): Promise<IssueAccess | null> {
  if ((await issuePass(communityId, issueId, host)) !== NO_PASS) return null;
  registerInitiativeHost(issueId, host.server, host.agent, communityId);
  try {
    return (await issueIsMembersOnly(issueId)) ? { kind: 'unreachable', error: undefined } : null;
  } catch (err) {
    return isNotThere(err) ? { kind: 'missing' } : { kind: 'unreachable', error: err };
  }
}

/**
 * Whether the person's node holds the community as a member's does (a partner),
 * though it refused the read: their copy is still catching up with their join.
 * A guest, who came with an invitation and is not in yet, is no member. Rejects
 * when the node cannot say what it holds.
 */
async function joinedAlready(communityId: string): Promise<boolean> {
  return (await myContracts()).some((c) => same(c.id, communityId) && c.role === 'partner');
}

async function resolve(communityId: string, issueId: string, link: IssueHost | null): Promise<IssueAccess> {
  let held: { membersOnly: boolean } | null = null;
  try {
    held = await communityAccess(communityId);
  } catch (err) {
    // Not held, or a members-only community that refuses this person: the link is all there is.
    // Anything else (no answer, an error page in place of one, signed out) says nothing yet.
    const kind = errorKind(err);
    if (kind !== 'notFound' && kind !== 'refused') return { kind: 'unreachable', error: err };
    if (kind === 'refused') {
      try {
        // No error is passed on: "refused" would read as the network's answer, and it is not one yet.
        if (await joinedAlready(communityId)) return { kind: 'unreachable', error: undefined };
      } catch (unread) {
        return { kind: 'unreachable', error: unread };
      }
    }
  }

  if (held) {
    let listed: IssueHost | null = null;
    try {
      const ref = (await getInitiativeRefs(communityId)).find((r) => same(r.contract, issueId));
      if (ref) listed = { server: ref.address, agent: ref.agent };
    } catch (err) {
      // Without its list a members-only community's issue gets no pass, and would refuse this member.
      if (held.membersOnly || !link) return { kind: 'unreachable', error: err };
    }
    const host = listed ?? link;
    if (!host) return { kind: 'missing' };
    if (held.membersOnly && !listed) {
      const refusal = await notListed(communityId, issueId, host);
      if (refusal) return refusal;
    }
    registerInitiativeHost(issueId, host.server, host.agent, communityId);
    return { kind: 'open', host, holdsCommunity: true, membersOnly: held.membersOnly };
  }

  if (!link) return { kind: 'missing' };
  registerInitiativeHost(issueId, link.server, link.agent, communityId);
  try {
    if (await issueIsMembersOnly(issueId)) return { kind: 'membersOnly' };
  } catch (err) {
    return isNotThere(err) ? { kind: 'missing' } : { kind: 'unreachable', error: err };
  }
  // An open community answers visitors: its name and what joining it takes, from the same node (a
  // member's, who raised the issue). Without them the page still reads the issue.
  const visitor = await openCommunityAt(communityId, link).catch(() => null);
  return {
    kind: 'open',
    host: link,
    holdsCommunity: false,
    membersOnly: false,
    communityName: visitor?.name || undefined,
    ...(visitor ? { visitor } : {}),
  };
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
