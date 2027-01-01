// How the issue page sends a reader who has not joined an open community to that community's page:
// router state naming the member's node that showed the community (the node that raised the issue).
// Only an in-app link sets it, so a community's address alone never carries it (a reload of that
// page keeps it, in the browser's history entry, and a copied address does not). The node is asked for the community's public copy only: a members-only community
// answers no visitor, and nothing is sent to it.
import type { ContractHost } from '../../services/ibc';

export interface CommunityVisit {
  via: ContractHost;
}

const AGENT = /^0x[0-9a-fA-F]{40}$/;

/** The node a community page was opened through, from its router state; null when there is none or it is not one. */
export function visitVia(state: unknown): ContractHost | null {
  const via = (state as { via?: unknown } | null)?.via as { server?: unknown; agent?: unknown } | undefined;
  if (!via || typeof via.server !== 'string' || typeof via.agent !== 'string' || !AGENT.test(via.agent)) return null;
  let url: URL;
  try {
    url = new URL(via.server);
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
  return { server: via.server, agent: via.agent };
}
