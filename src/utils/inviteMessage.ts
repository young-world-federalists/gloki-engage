import type { TFunction } from '../i18n';
import { decodeInviteRef, encodeInviteRef, shortCodeIn, shortLink, siteBase } from './shortLink.ts';

/** What a person needs to join a community: the sharer's node and id, and the community's id. */
interface InviteCode {
  server: string;
  agent: string;
  contract: string;
}

/**
 * An invitation as a link carries a few words to show before the community can be read (a
 * members-only one answers nobody who is not let in): its name and the inviter's name. They are
 * the inviter's word, shown as plain text only, and they let nobody in.
 */
export interface Invite extends InviteCode {
  /** The community's name, as the inviter's app knew it. */
  name: string;
  /** The inviter's first name, as their profile gave it. */
  by: string;
  /**
   * The inviter's door (CommunityDoor.sol) on their node, where the newcomer's app knocks so the
   * inviter is asked to let them in; '' in an invitation made before doors.
   */
  door: string;
  /** Which source the community is of (services/contracts/glokiEngageCommunity.ts). */
  edition: 1 | 2;
  /**
   * The key that lets one person into a members-only community (invitationKey.ts), or ''. Whoever
   * has it can come in, so a link carries it after its "#", which browsers send to no server.
   */
  key: string;
}

/** The query parameter of the join page that holds a link's invitation. */
export const INVITE_PARAM = 'invite';

const AGENT = /^0x[0-9a-fA-F]{40}$/;
/** A contract's id on an ibc-go node: 32 bytes as hex. */
const CONTRACT = /^0x[0-9a-fA-F]{64}$/;
/** A link's key, as its fragment gives it; what a chat app left after it (".", ")") is passed over. */
const KEY_IN_HASH = /^#(?:.*&)?k=([0-9a-f]{64})(?![0-9a-zA-Z])/;
const NAME_LIMIT = 80;
/** No honest invitation is longer; anything above is not read at all. */
const CODE_LIMIT = 2000;

function toBase64Url(text: string): string {
  let binary = '';
  for (const b of new TextEncoder().encode(text)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): string {
  const padded = code.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (code.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/**
 * A person's free words as one line of plain text: no control characters, no marks that turn
 * the reading direction around (they can make a name read as something else), cut to a length.
 */
function plainWords(value: unknown): string {
  if (typeof value !== 'string') return '';
  const line = value
    .slice(0, NAME_LIMIT * 4)
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .replace(/\p{Surrogate}/gu, '')
    .trim();
  return [...line].slice(0, NAME_LIMIT).join('').trim();
}

/** A node's address as a bare origin; empty unless https (http only on this machine, for development). */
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
  if (url.username || url.password || url.search || url.hash || !/^\/?$/.test(url.pathname)) return '';
  return url.origin;
}

/** The invitation as one query value: base64url of compact JSON, without its key. */
function encodeInvite(invite: Invite): string {
  const parts: unknown[] = [invite.edition, invite.server, invite.agent, invite.contract, plainWords(invite.name), plainWords(invite.by)];
  if (CONTRACT.test(invite.door)) parts.push(invite.door);
  return toBase64Url(JSON.stringify(parts));
}

/**
 * Reads an invitation code, and its key from the link's fragment (`hash`, "#k=…"); null when it is
 * not one. A garbled or cut-short code gives null, never a throw. A fragment that is no key is left
 * out: the invitation then works as one without a key.
 */
export function parseInvite(code: string | null | undefined, hash = ''): Invite | null {
  if (typeof code !== 'string' || !code || code.length > CODE_LIMIT || !/^[\w-]+$/.test(code)) return null;
  let parts: unknown;
  try {
    parts = JSON.parse(fromBase64Url(code));
  } catch {
    return null;
  }
  if (!Array.isArray(parts) || (parts[0] !== 1 && parts[0] !== 2) || parts.length < 4) return null;
  const edition = parts[0];
  const [, server, agent, contract, name, by, door] = parts as unknown[];
  const origin = nodeOrigin(server);
  if (!origin || typeof agent !== 'string' || !AGENT.test(agent) || typeof contract !== 'string' || !CONTRACT.test(contract)) return null;
  // A door that is not a contract id is left out: the invitation still works, the old way.
  const doorId = typeof door === 'string' && CONTRACT.test(door) ? door : '';
  return { server: origin, agent, contract, name: plainWords(name), by: plainWords(by), door: doorId, edition, key: KEY_IN_HASH.exec(hash)?.[1] ?? '' };
}

/**
 * The page that opens an invitation, inside the app. The invitation stands after the `#`, as its key
 * does: a browser never sends that part to the site, so a reload, or an address opened from a chat
 * app, tells the site's host neither the community's name nor the inviter's (release test, 31 December
 * 2026, S5-T3-1). An address from before, with `?invite=`, still opens (inviteCodeIn).
 */
export function invitePath(invite: Invite): string {
  return `/identity/join#${INVITE_PARAM}=${encodeInvite(invite)}${invite.key ? `&k=${invite.key}` : ''}`;
}

/** The invitation code an address names (`location.search` and `.hash`): after the `#`, or as `?invite=` in an address from before; null when none. */
export function inviteCodeIn(search: string, hash: string): string | null {
  const inQuery = new URLSearchParams(search).get(INVITE_PARAM);
  if (inQuery !== null) return inQuery;
  return hash.startsWith('#') ? new URLSearchParams(hash.slice(1)).get(INVITE_PARAM) : null;
}

/**
 * The link to send: the short one (`/j#…`, utils/shortLink.ts), which this device turns back into
 * the join page with the invitation in it; the long join page address when the facts do not fit one.
 */
export function inviteLink(invite: Invite): string {
  return shortLink('invite', encodeInviteRef(invite)) ?? `${siteBase()}${invitePath(invite)}`;
}

/**
 * The words that go with an invitation's link: who invites the person where, and for a link with a
 * key, that it lets in one person and for how long (`hours`, INVITATION_HOURS). Never the key itself.
 */
export function inviteWords(t: TFunction, { name, by, key }: Pick<Invite, 'name' | 'by' | 'key'>, hours: number): string {
  if (!key) {
    return name
      ? t('council.d.invite.open', 'Join {name} on Gloki. Open this link and press Join:', { name })
      : t('council.d.invite.openUnnamed', 'Join my community on Gloki. Open this link and press Join:');
  }
  const vars = { by, name: name || t('council.d.invite.aCommunity', 'a community'), n: hours };
  return by
    ? t('council.d.invite.key', '{by} invites you to {name} on Gloki. Open the link and press Join. The link is for you alone and works for {n} hours.', vars)
    : t('council.d.invite.keyNoName', 'You are invited to {name} on Gloki. Open the link and press Join. The link is for you alone and works for {n} hours.', vars);
}

/**
 * The invitation as a message a person can read, then its link alone on the last line, where chat
 * apps make it a link and draw its card. Opening the link is all they do; the page takes them
 * through signing in and back to joining. A link may carry a key: this goes by copy or by the
 * phone's share sheet, never inside another web address (a `wa.me` link would send the key to a server).
 */
export function inviteMessage(t: TFunction, invite: Invite, hours: number): string {
  return `${inviteWords(t, invite, hours)}\n${inviteLink(invite)}`;
}

/**
 * The code inside a pasted invitation: a short invitation link, a long one, or an older invitation, whose code is
 * one flat JSON object at its end (so it runs from the last "{" to the last "}", and words before
 * it, a community name with a brace in it included, do not matter). Null when there is none.
 */
export function inviteFromText(text: string): Invite | null {
  const short = shortCodeIn(text, '/j');
  const ref = short ? decodeInviteRef(short) : null;
  if (ref) return parseInvite(encodeInvite(ref), ref.key ? `#k=${ref.key}` : '');
  // A long link: the code after `?invite=` or `#invite=`, its key after `#k=` or `&k=` in the same address.
  const link = /[?&#]invite=([\w-]+)(\S*)/.exec(text);
  if (link) {
    const key = /[#&]k=([0-9a-f]{64})(?![0-9a-zA-Z])/.exec(link[2])?.[1];
    return parseInvite(link[1], key ? `#k=${key}` : '');
  }
  const to = text.lastIndexOf('}');
  const from = text.lastIndexOf('{', to);
  if (from < 0 || to <= from) return null;
  try {
    const parsed: unknown = JSON.parse(text.slice(from, to + 1));
    if (!parsed || typeof parsed !== 'object') return null;
    const { server, agent, contract } = parsed as Record<string, unknown>;
    if (typeof server !== 'string' || typeof agent !== 'string' || typeof contract !== 'string') return null;
    if (!server || !agent || !contract) return null;
    return { server, agent, contract, name: '', by: '', door: '', edition: 1, key: '' };
  } catch {
    return null;
  }
}

/**
 * A pasted invitation as an address on this very site (`base`: `import.meta.env.BASE_URL`), or null.
 * The staging and the main site use one network, so a link made on the other one is good here. The
 * address in front is not looked at, whatever its host: the link is read, never opened, and its key
 * goes after the "#" of this site's own address.
 */
export function pastedInvitePath(text: string, base: string): string | null {
  const invite = inviteFromText(text);
  return invite && `${base.replace(/\/$/, '')}${invitePath(invite)}`;
}

/** Whether an address (`location.pathname`, `.search`, `.hash`) is the join page with an invitation that cannot be read: a link that was cut off. */
export function isCutInvite(pathname: string, search: string, hash = ''): boolean {
  if (!/\/identity\/join\/?$/.test(pathname)) return false;
  const code = inviteCodeIn(search, hash);
  return code !== null && !parseInvite(code);
}

/**
 * The invitation the join page shows. The one in the address always wins (`code`, its `invite`
 * parameter, null when it has none); a damaged one gives none, never the one kept from before.
 * Only an address that names no invitation shows the kept one.
 */
export function inviteToShow(code: string | null, hash: string, kept: () => Invite | null): Invite | null {
  return code === null ? kept() : parseInvite(code, hash);
}

// ─── Kept on this device between opening the link and joining ──────────────
// A newcomer signs in and gives their name before they can join; the invite
// they opened waits here so the welcome steps can bring them back to it.

const PENDING_KEY = 'gloki.pendingInvite';

/** Keeps an opened invitation while the person signs in and gives their name. */
export function rememberInvite(invite: Invite): void {
  try {
    localStorage.setItem(PENDING_KEY, invitePath(invite));
  } catch {
    /* storage blocked: the address still carries the invitation */
  }
}

/** The invitation waiting to be finished; null when none. */
export function pendingInvite(): Invite | null {
  try {
    const kept = localStorage.getItem(PENDING_KEY) ?? '';
    // Before keys the bare code was kept.
    return inviteFromText(kept) ?? parseInvite(kept);
  } catch {
    return null;
  }
}

/** Forgets the waiting invitation if it is one to `contract`: the person joined it, or it takes no one any more. */
export function forgetInviteTo(contract: string): void {
  if (pendingInvite()?.contract.toLowerCase() === contract.toLowerCase()) forgetInvite();
}

/** Forgets the waiting invitation: the person put it aside, or signed out. */
export function forgetInvite(): void {
  try {
    localStorage.removeItem(PENDING_KEY);
  } catch {
    /* nothing to forget */
  }
}

// ─── Communities this person asked to join on this device ──────────────────
// A members-only community refuses a person no member has let in yet. Once
// they have pressed Join, the page tries again by itself, without opening the
// node's page, until a member has let them in. Nobody is joined who did not ask.

const ASKED_KEY = 'gloki.askedToJoin';
// The knocks that got through, apart from the asking: a knock can fail (the inviter's node is away),
// and the page must not say that someone was asked when nobody was.
const KNOCKED_KEY = 'gloki.knockedToJoin';

function storedList(at: string): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(at) ?? '[]');
    return Array.isArray(list) ? list.filter((e): e is string => typeof e === 'string') : [];
  } catch {
    return [];
  }
}

function storeList(at: string, list: string[]): void {
  try {
    localStorage.setItem(at, JSON.stringify(list.slice(-20)));
  } catch {
    /* storage blocked: the person presses Join again */
  }
}

const askKey = (me: string, contract: string) => `${me} ${contract}`.toLowerCase();

export function hasAskedToJoin(me: string, contract: string): boolean {
  return storedList(ASKED_KEY).includes(askKey(me, contract));
}

export function noteAskedToJoin(me: string, contract: string, asked: boolean): void {
  const key = askKey(me, contract);
  const rest = storedList(ASKED_KEY).filter((k) => k !== key);
  storeList(ASKED_KEY, asked ? [...rest, key] : rest);
  if (!asked) storeList(KNOCKED_KEY, storedList(KNOCKED_KEY).filter((k) => !k.startsWith(`${key} `)));
}

/** Whether this person's knock for a community got through at that very door. */
export function hasKnocked(me: string, contract: string, door: string): boolean {
  return storedList(KNOCKED_KEY).includes(`${askKey(me, contract)} ${door.toLowerCase()}`);
}

export function noteKnocked(me: string, contract: string, door: string): void {
  const key = `${askKey(me, contract)} ${door.toLowerCase()}`;
  storeList(KNOCKED_KEY, [...storedList(KNOCKED_KEY).filter((k) => k !== key), key]);
}
