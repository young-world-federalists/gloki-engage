// The list of verified people is not public. A person who wants a vouch gets
// a verified person's agent id from that person, as a link to the request
// page or as the bare id.

const ASK_PARAM = 'ask';
// Forty hex digits, not all zero: the zero address is no one's.
const AGENT = /^0x(?!0{40}$)[0-9a-fA-F]{40}$/;

/** The link a verified person sends to someone who wants their vouch. */
export function vouchLink(agent: string): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}`;
  return `${base}/identity/verification/request?${ASK_PARAM}=${agent}`;
}

/** What the request page was opened with, if anything. */
export function askInParams(params: URLSearchParams): string {
  return params.get(ASK_PARAM) ?? '';
}

/** The agent id in what a person pasted: a bare id, or a verified person's link. */
export function agentToAsk(text: string): string | null {
  const pasted = text.trim();
  if (AGENT.test(pasted)) return pasted;
  let link: URL;
  try {
    link = new URL(pasted);
  } catch {
    return null;
  }
  const agent = link.searchParams.get(ASK_PARAM) ?? '';
  return AGENT.test(agent) ? agent : null;
}
