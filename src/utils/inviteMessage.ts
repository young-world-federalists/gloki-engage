import type { TFunction } from '../i18n';

/** What a person needs to join a community: the sharer's node and id, and the community's id. */
export interface InviteCode {
  server: string;
  agent: string;
  contract: string;
}

/** The address of the page where an invitation is pasted. */
export function joinPageUrl(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}/identity/join`;
}

/**
 * The invitation as a message a person can read: what to do, then the code on its own lines.
 * The join page reads the code back out of the whole message (`inviteFromText`), so the person
 * who receives it pastes all of it.
 */
export function inviteMessage(t: TFunction, name: string, code: InviteCode): string {
  const words = t(
    'community.inviteMessage',
    'Join {name} on Gloki. 1. Open {url} and sign in. 2. Paste this whole message. 3. Press Join community.',
    { name, url: joinPageUrl() },
  );
  return `${words}\n\n${JSON.stringify(code, null, 2)}`;
}

/**
 * The code inside a pasted invitation. The code is one flat object, so it runs from the last "{"
 * to the last "}": words before it, a community name with a brace in it included, do not matter.
 * Null when there is none.
 */
export function inviteFromText(text: string): InviteCode | null {
  const to = text.lastIndexOf('}');
  const from = text.lastIndexOf('{', to);
  if (from < 0 || to <= from) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(from, to + 1));
    if (!parsed || typeof parsed !== 'object') return null;
    const { server, agent, contract } = parsed as Record<string, unknown>;
    if (typeof server !== 'string' || typeof agent !== 'string' || typeof contract !== 'string') return null;
    if (!server || !agent || !contract) return null;
    return { server, agent, contract };
  } catch {
    return null;
  }
}
