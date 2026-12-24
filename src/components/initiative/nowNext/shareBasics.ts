// What a share message needs to say about an issue (PLAN.md 5.5.5): its
// address, and whether its community is members-only (then the message names
// no title). Shared by the box and ShareMessageButton.
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAppSelector } from '../../../store/hooks';
import { isDemoDataMode } from '../../../services/dataMode';
import { communityAccess } from '../../../services/contracts/glokiEngageCommunity';

const ISSUE_PATH = /\/initiative\/([^/]+)\/([^/]+)\/([^/]+)\/([^/?#]+)/;

/** The issue page's full address, from the host given, else the page's own route; a demo issue's keeps `?demo=true`. */
function issueLink(issueId: string, communityId: string, host: { server?: string; agent?: string } | null, pathname: string, demo: boolean): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}`;
  let server = host?.server;
  let agent = host?.agent;
  if (!server || !agent) {
    const m = ISSUE_PATH.exec(pathname);
    if (m && m[4] === issueId) {
      server = decodeURIComponent(m[1]);
      agent = decodeURIComponent(m[2]);
    }
  }
  return `${base}/initiative/${encodeURIComponent(server || '_')}/${encodeURIComponent(agent || '_')}/${communityId}/${issueId}${demo ? '?demo=true' : ''}`;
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
