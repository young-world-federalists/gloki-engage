// The pilot's invite link (W7; docs/PILOT.md, "What a participant does", 1).
// One link a person can tap: it names the community, the round and where they
// live, and carries a few words to show before anything can be read from the
// network (who invites, what is decided, the dates). Everything in it is the
// inviter's word and the page says so; nothing in it is a secret, and it lets
// nobody in (a member still approves each person).
//
// Pure but for the three small functions at the end, which keep a tapped
// invite on this device while the person signs in and gives their name.
import type { Invite, RoundRef } from './types.ts';

/** The query parameter of `/invite` that holds the invite. */
export const INVITE_PARAM = 'i';

const AGENT = /^0x[0-9a-fA-F]{40}$/;
const WORDS_LIMIT = 200;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): string {
  const padded = code.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (code.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/** The invite as one query value: base64url of compact JSON. */
export function encodeInvite(invite: Invite): string {
  return toBase64Url(JSON.stringify([
    1, invite.server, invite.agent, invite.community, invite.round,
    invite.communityName, invite.roundTitle, invite.inviterName, invite.joinBy, invite.voteCloses,
  ]));
}

/** Reads an invite code; null when it is not one. Free words are cut to a safe length. */
export function parseInvite(code: string | null | undefined): Invite | null {
  if (!code) return null;
  let parts: unknown;
  try {
    parts = JSON.parse(fromBase64Url(code));
  } catch {
    return null;
  }
  if (!Array.isArray(parts) || parts[0] !== 1 || parts.length < 10) return null;
  const [, server, agent, community, round, communityName, roundTitle, inviterName, joinBy, voteCloses] = parts as unknown[];
  const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, WORDS_LIMIT) : '');
  const date = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : '');
  if (typeof server !== 'string' || !/^https?:\/\//.test(server)) return null;
  if (typeof agent !== 'string' || !AGENT.test(agent)) return null;
  if (typeof community !== 'string' || !community || typeof round !== 'string' || !round) return null;
  return {
    server, agent, community, round,
    communityName: text(communityName), roundTitle: text(roundTitle), inviterName: text(inviterName),
    joinBy: date(joinBy), voteCloses: date(voteCloses),
  };
}

/** The in-app path of an invite: `/invite?i=…`. */
export function invitePath(invite: Invite): string {
  return `/invite?${INVITE_PARAM}=${encodeInvite(invite)}`;
}

/** The full link to send. `basePath` is the site's base (Vite's BASE_URL). */
export function makeInviteLink(invite: Invite, origin: string, basePath = '/'): string {
  return `${origin}${basePath.replace(/\/$/, '')}${invitePath(invite)}`;
}

/** The round an invite leads to. */
export function roundOfInvite(invite: Invite): RoundRef {
  return { server: invite.server, agent: invite.agent, community: invite.community, round: invite.round };
}

// ─── Kept on the device between the tap and the join ────────────────────────

const PENDING_KEY = 'gloki.pilot.invite';

/** Keeps a tapped invite while the person signs in and gives their name. */
export function rememberInvite(code: string): void {
  try {
    if (parseInvite(code)) localStorage.setItem(PENDING_KEY, code);
  } catch { /* storage blocked: the URL still carries the invite */ }
}

/** The invite waiting to be finished, as its code; null when none. */
export function pendingInvite(): string | null {
  try {
    const code = localStorage.getItem(PENDING_KEY);
    return parseInvite(code) ? code : null;
  } catch {
    return null;
  }
}

/** Forgets the waiting invite: the person joined, or turned it down. */
export function forgetInvite(): void {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch { /* nothing to forget */ }
}
