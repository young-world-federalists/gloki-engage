// Where "Join" takes a reader who is not a member of an issue's community. One
// place for the box's button, the ballot's note, the Causes and Solutions
// notes and the stage gates, so every "Join" on the issue page goes to the same page.
import { createContext, useContext } from 'react';
import { useDemoLink } from '../../../hooks/useDemoMode';
import { invitePath } from '../../../utils/inviteMessage';
import type { OpenCommunity } from '../../../services/contracts/glokiEngageCommunity';
import type { ContractHost } from '../../../services/ibc';

/**
 * The join page of the open community whose issue is on the screen, for a reader who does not hold
 * it; null anywhere else. The issue page sets it from what the community's public copy said
 * (IssuePage.access.ts), never from a link alone: a members-only community answers no visitor.
 */
export const OpenJoinContext = createContext<string | null>(null);

// The same, kept while the app is open, for the pages an issue page leads to (its result): those
// open only through the issue page for a reader who has not joined, and say no more themselves.
const openJoins = new Map<string, string>();

/** Keeps where joining an open community goes, as the issue page found it. */
export function rememberOpenJoin(communityId: string, path: string): void {
  openJoins.set(communityId.toLowerCase(), path);
}

/**
 * Joining an open community a person has not joined: the join page, with the community named and
 * one button, through `host`, a member's node (the one that raised the issue, or the one the person
 * came from). It carries no key and lets nobody into a members-only community.
 */
export function openJoinPath(communityId: string, host: ContractHost, community: OpenCommunity): string {
  return invitePath({
    server: host.server,
    agent: host.agent,
    contract: communityId,
    name: community.name,
    by: '',
    door: '',
    edition: community.edition,
    key: '',
  });
}

/**
 * The page for joining. A reader whose node holds the community (one who
 * joined it but is not on its member list) goes to the community's page; a
 * reader of an open community's issue goes to joining that community
 * (`openJoin`); anyone else goes to "Join a community", where an invitation is
 * opened, pasted or scanned.
 */
function joinPath(communityId: string, holdsCommunity: boolean, openJoin: string | null): string {
  if (holdsCommunity) return `/community/${communityId}`;
  return openJoin ?? '/identity/join';
}

/** {@link joinPath} on the page's data layer: a demo page's link keeps `?demo=true`. */
export function useJoinPath(communityId: string, holdsCommunity: boolean): string {
  const demoLink = useDemoLink();
  const openJoin = useContext(OpenJoinContext) ?? openJoins.get(communityId.toLowerCase()) ?? null;
  return demoLink(joinPath(communityId, holdsCommunity, openJoin));
}
