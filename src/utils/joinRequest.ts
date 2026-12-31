// A members-only community lets in only people a member has named, by their
// agent id. A person who wants to join sends a member that id, as a link to
// the community's member page or as the bare id.

const LET_IN_PARAM = 'letIn';
// Forty hex digits, not all zero: the zero address is no one's.
const AGENT = /^0x(?!0{40}$)[0-9a-fA-F]{40}$/;

// The person's name rides along for the member's page to show. It is their own word,
// shown as plain text only; the agent id alone decides who is let in.
const NAME_PARAM = 'name';
const NAME_LIMIT = 60;

/** The link a person sends a member to be let into a community. */
export function joinRequestLink(communityId: string, agent: string, name = ''): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}`;
  return `${base}${letInPath(communityId, agent, name)}`;
}

/**
 * The in-app path of the member page that lets this person in. `knocked`: the request came from a
 * knock at the member's door (services/contracts/communityDoor.ts), not from a link the person sent.
 */
export function letInPath(communityId: string, agent: string, name = '', knocked = false): string {
  const named = cleanName(name);
  return `/community/${communityId}/members?${LET_IN_PARAM}=${agent}${named ? `&${NAME_PARAM}=${encodeURIComponent(named)}` : ''}${knocked ? `&${VIA_PARAM}=door` : ''}`;
}

const VIA_PARAM = 'via';

/** Whether the member page was opened from a knock at the member's door. */
export function knockInParams(params: URLSearchParams): boolean {
  return params.get(VIA_PARAM) === 'door';
}

/** The request a member page was opened with, if any. */
export function requestInParams(params: URLSearchParams): string {
  return params.get(LET_IN_PARAM) ?? '';
}

/** The name the person gave in their request link, as one short line of plain text. */
export function nameInParams(params: URLSearchParams): string {
  return cleanName(params.get(NAME_PARAM) ?? '');
}

/** A name a person typed, as one short line of plain text: no control or direction marks. */
export function cleanName(value: string): string {
  const line = value
    .slice(0, NAME_LIMIT * 4)
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .replace(/\p{Surrogate}/gu, '')
    .trim();
  return [...line].slice(0, NAME_LIMIT).join('').trim();
}

/**
 * The agent id in what a member pasted: a bare id, a request link, or the whole
 * message the join page gives a newcomer to send, with the link in it. A link
 * names its community, so one made for another community is refused: the
 * member would let the person into the wrong one. Two different people in one
 * text are refused too, and an id among other words is never taken.
 */
export function agentInRequest(text: string, communityId: string): string | null {
  const pasted = text.trim();
  if (AGENT.test(pasted)) return pasted;
  const found = (pasted.match(/https?:\/\/\S+/g) ?? [])
    .filter((address) => address.includes(`${LET_IN_PARAM}=`))
    // A full stop or a bracket after the link belongs to the words around it.
    .map((address) => agentInLink(address.replace(/[^\w/-]+$/, ''), communityId));
  const [agent] = found;
  return agent && found.every((other) => other?.toLowerCase() === agent.toLowerCase()) ? agent : null;
}

function agentInLink(address: string, communityId: string): string | null {
  let link: URL;
  try {
    link = new URL(address);
  } catch {
    return null;
  }
  const agent = link.searchParams.get(LET_IN_PARAM) ?? '';
  const community = /\/community\/([^/]+)\/members\/?$/.exec(link.pathname)?.[1] ?? '';
  return AGENT.test(agent) && community.toLowerCase() === communityId.toLowerCase() ? agent : null;
}
