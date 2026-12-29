// Short share links. The links the app gives people to send (an issue, a result, an invitation, a
// vouch request) used to spell out every id as hex in the path or as base64 of JSON, which made
// them 250 to 450 characters long. The same facts as bytes are less than half that.
//
//   /i#<code>  an issue         node, agent, community, issue
//   /r#<code>  a result         community, issue
//   /j#<code>  an invitation    node, agent, community, door, names, and the key when there is one
//   /v#<code>  a vouch request  the verified person's agent id
//
// Nothing is looked up anywhere: the app reads the code on this device and opens the long address
// it stands for (expandShortLink, called before the app renders). There is no shortening service
// that could see who opens what, and the long addresses keep working.
//
// The code stands after the `#`, which browsers send to no server, so the site's host does not see
// which issue or community a link opens either. An invitation's key keeps its full 32 bytes: a
// short link is no easier to guess than the long one.
//
// Never renumber NODES or change a layout: links already sent must keep opening. A new layout gets
// a new first byte. Pure but for the functions marked "in the browser".
import { keccak_256 } from '@noble/hashes/sha3.js';

/** The first byte of every code. */
const LAYOUT = 1;

/**
 * Nodes a code names by one byte. Hostnames of nodes never change (each person signs through their
 * own node). Append only; never reuse a number. Any other node is spelled out in the code.
 */
const NODES: Record<number, string> = {
  1: 'https://node1.globaldemocracyinitiative.org',
  2: 'https://ouri.gloki.contact',
  3: 'https://gdi.gloki.contact',
};
/** A node spelled out: https, then http (this machine only, for development). */
const NODE_HTTPS = 0x80;
const NODE_HTTP = 0x81;
/** No node: an issue whose host was not known when the link was made ("_" in the long address). */
const NODE_NONE = 0;

const AGENT = /^0x[0-9a-fA-F]{40}$/;
const CONTRACT = /^0x[0-9a-f]{64}$/;
const KEY = /^[0-9a-f]{64}$/;
/** No honest code is longer; anything above is not read at all. */
const CODE_LIMIT = 1200;
/** Free words (a community's name, the inviter's name) at most this many bytes each. */
const WORDS_LIMIT = 255;

// ─── Bytes ─────────────────────────────────────────────────────────────────

function hexBytes(hex: string): number[] {
  const out: number[] = [];
  for (let i = 2; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

const toHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

function toBase64Url(bytes: number[]): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): Uint8Array | null {
  if (!code || code.length > CODE_LIMIT || !/^[\w-]+$/.test(code)) return null;
  try {
    const binary = atob(code.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (code.length % 4)) % 4));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/** An agent id as Ethereum writes it (EIP-55), so a decoded id is the same string the app keeps. */
export function checksumAgent(lowerHex: string): string {
  const hash = toHex(keccak_256(new TextEncoder().encode(lowerHex)));
  let out = '0x';
  for (let i = 0; i < lowerHex.length; i++) {
    const c = lowerHex[i];
    out += parseInt(hash[i], 16) >= 8 ? c.toUpperCase() : c;
  }
  return out;
}

/** Reads a code front to back; every read past the end throws, and `read` turns that into null. */
class Reader {
  private at = 0;
  private readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
  byte(): number {
    if (this.at >= this.bytes.length) throw new RangeError('short');
    return this.bytes[this.at++];
  }
  take(n: number): Uint8Array {
    if (this.at + n > this.bytes.length) throw new RangeError('short');
    const out = this.bytes.slice(this.at, this.at + n);
    this.at += n;
    return out;
  }
  contract(): string {
    return `0x${toHex(this.take(32))}`;
  }
  agent(): string {
    return checksumAgent(toHex(this.take(20)));
  }
  words(): string {
    const n = this.byte();
    return new TextDecoder('utf-8', { fatal: true }).decode(this.take(n));
  }
  node(): string {
    const tag = this.byte();
    if (tag === NODE_NONE) return '';
    if (NODES[tag]) return NODES[tag];
    if (tag !== NODE_HTTPS && tag !== NODE_HTTP) throw new RangeError('node');
    const n = this.byte();
    const host = new TextDecoder('utf-8', { fatal: true }).decode(this.take(n));
    if (!/^[a-z0-9.-]+(:\d{1,5})?$/.test(host)) throw new RangeError('node');
    if (tag === NODE_HTTP && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) throw new RangeError('node');
    return `${tag === NODE_HTTP ? 'http' : 'https'}://${host}`;
  }
  done(): void {
    if (this.at !== this.bytes.length) throw new RangeError('long');
  }
}

function read<T>(code: string, body: (r: Reader) => T): T | null {
  const bytes = fromBase64Url(code);
  if (!bytes) return null;
  try {
    const r = new Reader(bytes);
    if (r.byte() !== LAYOUT) return null;
    const out = body(r);
    r.done();
    return out;
  } catch {
    return null;
  }
}

/** A node as bytes; null when it is neither https nor http on this machine. */
function nodeBytes(server: string): number[] | null {
  const known = Object.entries(NODES).find(([, origin]) => origin === server);
  if (known) return [Number(known[0])];
  const m = /^(https?):\/\/([a-z0-9.-]+(:\d{1,5})?)$/.exec(server);
  if (!m) return null;
  const host = new TextEncoder().encode(m[2]);
  if (host.length > 200) return null;
  if (m[1] === 'http' && !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(m[2])) return null;
  return [m[1] === 'https' ? NODE_HTTPS : NODE_HTTP, host.length, ...host];
}

/** Free words as bytes, cut at a whole character so they fit WORDS_LIMIT. */
function wordsBytes(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const b = new TextEncoder().encode(ch);
    if (out.length + b.length > WORDS_LIMIT) break;
    out.push(...b);
  }
  return [out.length, ...out];
}

/** A code, but only when reading it back gives exactly what was given (an id in another case gives null). */
function sealed<T>(bytes: number[], back: (code: string) => T | null, same: (t: T) => boolean): string | null {
  const code = toBase64Url(bytes);
  const read = back(code);
  return read !== null && same(read) ? code : null;
}

// ─── Issues ────────────────────────────────────────────────────────────────

export interface IssueRef {
  /** The issue's node, or '' when the link was made without it. */
  server: string;
  /** The agent hosting the issue on that node, or '' with no node. */
  agent: string;
  community: string;
  issue: string;
}

export function encodeIssue(ref: IssueRef): string | null {
  if (!CONTRACT.test(ref.community) || !CONTRACT.test(ref.issue)) return null;
  const hosted = !!(ref.server && ref.agent);
  const node = hosted ? nodeBytes(ref.server) : [NODE_NONE];
  if (!node || (hosted && !AGENT.test(ref.agent))) return null;
  const bytes = [LAYOUT, ...node, ...(hosted ? hexBytes(ref.agent.toLowerCase()) : []), ...hexBytes(ref.community), ...hexBytes(ref.issue)];
  return sealed(bytes, decodeIssue, (r) => r.server === (hosted ? ref.server : '') && r.agent === (hosted ? ref.agent : '') && r.community === ref.community && r.issue === ref.issue);
}

export function decodeIssue(code: string): IssueRef | null {
  return read(code, (r) => {
    const server = r.node();
    const agent = server ? r.agent() : '';
    return { server, agent, community: r.contract(), issue: r.contract() };
  });
}

// ─── Results ───────────────────────────────────────────────────────────────

export interface ResultRef {
  community: string;
  issue: string;
}

export function encodeResult(ref: ResultRef): string | null {
  if (!CONTRACT.test(ref.community) || !CONTRACT.test(ref.issue)) return null;
  return toBase64Url([LAYOUT, ...hexBytes(ref.community), ...hexBytes(ref.issue)]);
}

export function decodeResult(code: string): ResultRef | null {
  return read(code, (r) => ({ community: r.contract(), issue: r.contract() }));
}

// ─── Vouch requests ────────────────────────────────────────────────────────

export function encodeAgent(agent: string): string | null {
  if (!AGENT.test(agent)) return null;
  return sealed([LAYOUT, ...hexBytes(agent.toLowerCase())], decodeAgent, (a) => a === agent);
}

export function decodeAgent(code: string): string | null {
  return read(code, (r) => r.agent());
}

// ─── Invitations ───────────────────────────────────────────────────────────

/** What an invitation link carries (utils/inviteMessage.ts `Invite`). */
export interface InviteRef {
  server: string;
  agent: string;
  contract: string;
  name: string;
  by: string;
  door: string;
  edition: 1 | 2;
  key: string;
}

const HAS_DOOR = 0x04;
const HAS_KEY = 0x08;

export function encodeInviteRef(invite: InviteRef): string | null {
  const node = nodeBytes(invite.server);
  if (!node || !AGENT.test(invite.agent) || !CONTRACT.test(invite.contract)) return null;
  if (invite.edition !== 1 && invite.edition !== 2) return null;
  const door = CONTRACT.test(invite.door) ? invite.door : '';
  const key = KEY.test(invite.key) ? invite.key : '';
  const flags = invite.edition | (door ? HAS_DOOR : 0) | (key ? HAS_KEY : 0);
  const bytes = [
    LAYOUT, flags, ...node, ...hexBytes(invite.agent.toLowerCase()), ...hexBytes(invite.contract),
    ...(door ? hexBytes(door) : []), ...wordsBytes(invite.name), ...wordsBytes(invite.by), ...(key ? hexBytes(`0x${key}`) : []),
  ];
  return sealed(bytes, decodeInviteRef, (r) => r.server === invite.server && r.agent === invite.agent && r.contract === invite.contract
    && r.door === door && r.key === key && r.edition === invite.edition);
}

export function decodeInviteRef(code: string): InviteRef | null {
  return read(code, (r) => {
    const flags = r.byte();
    const edition = flags & 0x03;
    if ((edition !== 1 && edition !== 2) || flags & ~0x0f) throw new RangeError('flags');
    const server = r.node();
    if (!server) throw new RangeError('node');
    const agent = r.agent();
    const contract = r.contract();
    const door = flags & HAS_DOOR ? r.contract() : '';
    const name = r.words();
    const by = r.words();
    const key = flags & HAS_KEY ? toHex(r.take(32)) : '';
    return { server, agent, contract, door, name, by, edition: edition as 1 | 2, key };
  });
}

// ─── Where a short link leads ──────────────────────────────────────────────

/** The one-letter paths, after the site's base. */
export const SHORT_PATHS = { issue: '/i', result: '/r', invite: '/j', vouch: '/v' } as const;

const FALLBACK: Record<string, string> = { '/i': '/', '/r': '/', '/j': '/identity/join', '/v': '/identity/verification/request' };

/** Where an invitation whose code cannot be read leads: the join page, which says the link is not complete. */
const CUT_INVITE = '/identity/join?invite=cut';

/** The code in a short link's fragment, without what a chat app or a tracker left after it (".", ")", "&fbclid=…"). */
const codeOf = (hash: string): string => /^#?([\w-]*)/.exec(hash)?.[1] ?? '';

/**
 * The long in-app address a short link stands for. `path` is the address after the site's base,
 * `hash` its fragment with the "#". Null when `path` is no short link; a short link without a
 * code, or whose code cannot be read, leads to its page without one (cutShortLink tells the two apart).
 * `invitePath` makes an invitation's in-app address (utils/inviteMessage.ts), passed in to keep
 * this file free of the app.
 */
export function expandShortPath(path: string, hash: string, invitePath: (invite: InviteRef) => string): string | null {
  const at = path.replace(/\/$/, '');
  if (!(at in FALLBACK)) return null;
  const cut = at === SHORT_PATHS.invite && /[^#]/.test(hash);
  return longPath(at, codeOf(hash), invitePath) ?? (cut ? CUT_INVITE : FALLBACK[at]);
}

/** The kind of a short link that has a code which cannot be read (cut off on the way, or changed); null for any other address. */
export function cutShortLink(path: string, hash: string): keyof typeof SHORT_PATHS | null {
  const at = path.replace(/\/$/, '');
  const kind = (Object.keys(SHORT_PATHS) as (keyof typeof SHORT_PATHS)[]).find((k) => SHORT_PATHS[k] === at);
  if (!kind || !/[^#]/.test(hash)) return null;
  return longPath(at, codeOf(hash), () => at) === null ? kind : null;
}

function longPath(at: string, code: string, invitePath: (invite: InviteRef) => string): string | null {
  const hex = (id: string) => encodeURIComponent(id);
  if (at === SHORT_PATHS.issue) {
    const ref = decodeIssue(code);
    if (ref) return `/initiative/${hex(ref.server || '_')}/${hex(ref.agent || '_')}/${ref.community}/${ref.issue}`;
  } else if (at === SHORT_PATHS.result) {
    const ref = decodeResult(code);
    if (ref) return `/mandate/${ref.community}/${ref.issue}`;
  } else if (at === SHORT_PATHS.invite) {
    const ref = decodeInviteRef(code);
    if (ref) return invitePath(ref);
  } else {
    const agent = decodeAgent(code);
    if (agent) return `/identity/verification/request?ask=${agent}`;
  }
  return null;
}

/** The code in a pasted short link of one kind (`/j`, `/v`), or null. A query an app put before the "#" (`?fbclid=…`) is passed over. */
export function shortCodeIn(text: string, kind: '/j' | '/v'): string | null {
  return new RegExp(`${kind}/?(?:\\?[^#\\s]*)?#([\\w-]{20,${CODE_LIMIT}})(?![\\w-])`).exec(text)?.[1] ?? null;
}

// ─── In the browser ────────────────────────────────────────────────────────

/** The site's own address, with its base and no slash at the end. */
export function siteBase(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/$/, '')}`;
}

/** A full short link, or null when the facts do not fit one (then use the long address). */
export function shortLink(kind: keyof typeof SHORT_PATHS, code: string | null): string | null {
  return code ? `${siteBase()}${SHORT_PATHS[kind]}#${code}` : null;
}

/**
 * In the browser, before the app renders: when the page's address is a short link, put the long
 * address it stands for in its place (history.replaceState, so Back does not return to it and no
 * page is fetched). Everything after that sees the address the app has always had: the sign-in page
 * keeps it, the join page reads its invitation and key as before. Returns the link's kind when its
 * code could not be read, so the page can say so (components/shared/CutLinkNotice.tsx).
 */
export function expandShortLinkInPlace(invitePath: (invite: InviteRef) => string): keyof typeof SHORT_PATHS | null {
  const root = import.meta.env.BASE_URL.replace(/\/$/, '');
  const { pathname, hash } = window.location;
  if (!pathname.startsWith(`${root}/`)) return null;
  const long = expandShortPath(pathname.slice(root.length), hash, invitePath);
  if (long === null) return null;
  window.history.replaceState(null, '', `${root}${long}`);
  return cutShortLink(pathname.slice(root.length), hash);
}
