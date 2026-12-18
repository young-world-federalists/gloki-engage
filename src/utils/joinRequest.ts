// A members-only community lets in only people a member has named, by their
// agent id. A person who wants to join sends a member that id, as a link to
// the community's member page or as the bare id.

const LET_IN_PARAM = 'letIn';
// Forty hex digits, not all zero: the zero address is no one's.
const AGENT = /^0x(?!0{40}$)[0-9a-fA-F]{40}$/;

/** The link a person sends a member to be let into a community. */
export function joinRequestLink(communityId: string, agent: string): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}`;
  return `${base}/community/${communityId}/members?${LET_IN_PARAM}=${agent}`;
}

/** The request a member page was opened with, if any. */
export function requestInParams(params: URLSearchParams): string {
  return params.get(LET_IN_PARAM) ?? '';
}

/**
 * The agent id in what a member pasted: a bare id, or a request link. A link
 * names its community, so one made for another community is refused: the
 * member would let the person into the wrong one.
 */
export function agentInRequest(text: string, communityId: string): string | null {
  const pasted = text.trim();
  if (AGENT.test(pasted)) return pasted;
  let link: URL;
  try {
    link = new URL(pasted);
  } catch {
    return null;
  }
  const agent = link.searchParams.get(LET_IN_PARAM) ?? '';
  const community = /\/community\/([^/]+)\/members\/?$/.exec(link.pathname)?.[1] ?? '';
  return AGENT.test(agent) && community.toLowerCase() === communityId.toLowerCase() ? agent : null;
}
