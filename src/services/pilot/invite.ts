// The pilot's invite link (W7; docs/PILOT.md, "What a participant does", 1).
// One link a person can tap: it names the community, the round and where they
// live, and carries a few words to show before anything can be read from the
// network (who invites, what is decided, the dates). Everything in it is the
// inviter's word and the page says so; nothing in it is a secret, and it lets
// nobody in (a member still approves each person).
//
// A link for one person has a key as well, after its `#`, where browsers send
// it to no server. The key lets its holder in with no one at the other end
// (services/contracts/glokiEngageCommunity.ts, "Invitations"), so it goes
// nowhere but into the copied or shared link: never into the query, a log, an
// error, a QR code or a wa.me address.
//
// Checks: every field is checked by shape and cut to a length when a link is
// read. A link that is cut short or garbled gives null, never a throw. There
// is no signature: a person who writes their own link can put any names in it,
// so show names as text only, and send nobody to an address from it but
// `server`, which is an https origin and nothing more.
//
// Pure but for the small functions at the end, which keep a tapped
// invite on this device while the person signs in and gives their name.
import { parseIsoTime } from './moments.ts';
import type { Invite, RoundRef } from './types.ts';

/** The query parameter of `/invite` that holds the invite. */
export const INVITE_PARAM = 'i';

/** A link's key, as its fragment gives it (the pattern of utils/inviteMessage.ts). */
const KEY_IN_HASH = /^#k=([0-9a-f]{64})$/;

const AGENT = /^0x[0-9a-fA-F]{40}$/;
/** A contract's id on an ibc-go node: 32 bytes as hex. */
const CONTRACT = /^0x[0-9a-fA-F]{64}$/;
/** Longest free words, in characters: enough for real names, short enough for a chat. */
const NAME_LIMIT = 80;
const TITLE_LIMIT = 160;
/** No honest invite is longer; anything above is not read at all. */
const CODE_LIMIT = 4000;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): string {
  const padded = code.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (code.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/**
 * A person's free words as one line of plain text: no control characters, no
 * marks that turn the reading direction around (they can make a name read as
 * something else), no half characters, cut to a length.
 */
function plainWords(value: unknown, limit: number): string {
  if (typeof value !== 'string') return '';
  const line = value
    .slice(0, limit * 4)
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .replace(/\p{Surrogate}/gu, '')
    .trim();
  return [...line].slice(0, limit).join('').trim();
}

/** The node's address as a bare origin; empty unless https (http only on this machine, for development). */
function nodeOrigin(value: unknown): string {
  if (typeof value !== 'string' || value.length > 200 || /[\s\p{Cc}\\]/u.test(value)) return '';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return '';
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return '';
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return '';
  return url.origin;
}

/** The invite as one query value: base64url of compact JSON. */
export function encodeInvite(invite: Invite): string {
  return toBase64Url(JSON.stringify([
    1, invite.server, invite.agent, invite.community, invite.round,
    plainWords(invite.communityName, NAME_LIMIT), plainWords(invite.roundTitle, TITLE_LIMIT), plainWords(invite.inviterName, NAME_LIMIT),
    invite.joinBy, invite.voteCloses,
  ]));
}

/** Reads an invite code; null when it is not one. Free words are cut to a safe length; a date that is not one is left empty. */
export function parseInvite(code: string | null | undefined): Invite | null {
  if (typeof code !== 'string' || code.length > CODE_LIMIT || !/^[\w-]+$/.test(code)) return null;
  let parts: unknown;
  try {
    parts = JSON.parse(fromBase64Url(code));
  } catch {
    return null;
  }
  if (!Array.isArray(parts) || parts[0] !== 1 || parts.length < 10) return null;
  const [, server, agent, community, round, communityName, roundTitle, inviterName, joinBy, voteCloses] = parts as unknown[];
  const date = (v: unknown) => (typeof v === 'string' && parseIsoTime(v) !== null ? v : '');
  const origin = nodeOrigin(server);
  if (!origin) return null;
  if (typeof agent !== 'string' || !AGENT.test(agent)) return null;
  if (typeof community !== 'string' || !CONTRACT.test(community) || typeof round !== 'string' || !CONTRACT.test(round)) return null;
  return {
    server: origin, agent, community, round,
    communityName: plainWords(communityName, NAME_LIMIT),
    roundTitle: plainWords(roundTitle, TITLE_LIMIT),
    inviterName: plainWords(inviterName, NAME_LIMIT),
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

/** The link for one person: an invite link with its key after the `#`. */
export const withInviteKey = (link: string, key: string): string => `${link}#k=${key}`;

/** The key in an address's fragment (`location.hash`); '' when there is none, or something that is no key. */
export function inviteKeyIn(hash: string | null | undefined): string {
  return KEY_IN_HASH.exec(hash ?? '')?.[1] ?? '';
}

/** The round an invite leads to. */
export function roundOfInvite(invite: Invite): RoundRef {
  return { server: invite.server, agent: invite.agent, community: invite.community, round: invite.round };
}

// ─── Kept on the device between the tap and the join ────────────────────────

const PENDING_KEY = 'gloki.pilot.invite';
/** The waiting invite's key, stored behind the code it came with, so that it is never used for another invite. */
const PENDING_SECRET = 'gloki.pilot.inviteKey';

/**
 * Keeps a tapped invite while the person signs in and gives their name, and the
 * key of a link for one person with it. Opened again without its key (coming
 * back from the welcome steps), the same invite keeps the one it had.
 */
export function rememberInvite(code: string, key = ''): void {
  try {
    if (!parseInvite(code)) return;
    localStorage.setItem(PENDING_KEY, code);
    if (key) localStorage.setItem(PENDING_SECRET, `${code}#k=${key}`);
    else if (!pendingInviteKey(code)) localStorage.removeItem(PENDING_SECRET);
  } catch { /* storage blocked: the URL still carries the invite */ }
}

/** The key kept for this invite; '' when none is. */
export function pendingInviteKey(code: string): string {
  try {
    const kept = localStorage.getItem(PENDING_SECRET) ?? '';
    return kept.startsWith(`${code}#`) ? inviteKeyIn(kept.slice(code.length)) : '';
  } catch {
    return '';
  }
}

/** Forgets the key alone: it lets nobody in any more, and the invite goes on without it. */
export function forgetInviteKey(): void {
  try {
    localStorage.removeItem(PENDING_SECRET);
  } catch { /* nothing to forget */ }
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
  forgetInviteKey();
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch { /* nothing to forget */ }
}
