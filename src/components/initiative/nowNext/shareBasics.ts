// What a share message needs to say about an issue (PLAN.md 5.5.5): its
// address, and whether its community is members-only (then the message names
// no title). Shared by the box and ShareMessageButton.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAppSelector } from '../../../store/hooks';
import { isDemoDataMode } from '../../../services/dataMode';
import { communityAccess } from '../../../services/contracts/glokiEngageCommunity';
import { encodeIssue, shortLink, siteBase } from '../../../utils/shortLink';

const ISSUE_PATH = /\/initiative\/([^/]+)\/([^/]+)\/([^/]+)\/([^/?#]+)/;

/**
 * The address to share for an issue, from the host given, else the page's own route: the short
 * link (utils/shortLink.ts), or the issue page's full address when it does not fit one. A demo
 * issue's is the full address with `?demo=true`.
 */
function issueLink(issueId: string, communityId: string, host: { server?: string; agent?: string } | null, pathname: string, demo: boolean): string {
  let server = host?.server;
  let agent = host?.agent;
  if (!server || !agent) {
    const m = ISSUE_PATH.exec(pathname);
    if (m && m[4] === issueId) {
      server = decodeURIComponent(m[1]);
      agent = decodeURIComponent(m[2]);
    }
  }
  return shareIssueLink({ server, agent, communityId, issueId, demo });
}

/** An issue's link to share: short unless it is a demo issue or its ids do not fit (utils/shortLink.ts). */
export function shareIssueLink({ server, agent, communityId, issueId, demo }: { server?: string; agent?: string; communityId: string; issueId: string; demo: boolean }): string {
  const hosted = !!server && !!agent && server !== '_' && agent !== '_';
  const short = demo ? null : shortLink('issue', encodeIssue({ server: hosted ? server : '', agent: hosted ? agent : '', community: communityId, issue: issueId }));
  return short ?? `${siteBase()}/initiative/${encodeURIComponent(server || '_')}/${encodeURIComponent(agent || '_')}/${communityId}/${issueId}${demo ? '?demo=true' : ''}`;
}

/** The issue page's address, from the community's list of issues or the route. */
export function useIssueLink(issueId: string, communityId: string): string {
  const { pathname } = useLocation();
  const listed = useAppSelector((s) => s.communities.communityCollaborations[communityId]?.find((c) => c.id === issueId) ?? null);
  return issueLink(issueId, communityId, listed ? { server: listed.hostServer, agent: listed.hostAgent } : null, pathname, isDemoDataMode());
}

/**
 * Whether the community is members-only: null until known. A community that
 * does not answer counts as members-only, so no message names its issue.
 * The demo layer has none.
 */
export function useMembersOnly(communityId: string, enabled = true): boolean | null {
  const demo = isDemoDataMode();
  const [known, setKnown] = useState<{ id: string; value: boolean } | null>(null);
  useEffect(() => {
    if (!enabled || !communityId || demo) return undefined;
    let cancelled = false;
    communityAccess(communityId).then(
      (a) => { if (!cancelled) setKnown({ id: communityId, value: a.membersOnly }); },
      () => { if (!cancelled) setKnown({ id: communityId, value: true }); },
    );
    return () => { cancelled = true; };
  }, [communityId, demo, enabled]);
  if (demo) return false;
  return known?.id === communityId ? known.value : null;
}
