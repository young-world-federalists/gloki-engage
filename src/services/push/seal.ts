// Sealing the messages that travel through the push relay. Not audited.
//
// Pure, WebCrypto only: the same file runs in the app, and in Node for the
// relay's tests. Every key comes from a members-only community's reader pass
// (HKDF-SHA256). The pass itself is never sent.
//
// What the sealing protects: the push relay, and Apple, Google, Mozilla and
// Microsoft, cannot read a message. They see a mailbox address that says
// nothing about the community, and a sealed block that is always the same size.
//
// What it does not protect:
//   - Any member can derive the keys, and so can anyone who was let in once,
//     and whoever runs a member's node. They can read messages and write new
//     ones. The pass never changes, so leaving does not take this away.
//   - The relay still sees when messages are sent, to which mailbox, from
//     which network address, and which devices are in a mailbox.
//   - A message does not say who wrote it, and nothing here proves it is true.

export interface PushKeys {
  mailbox: string;
  sealKey: CryptoKey;
  slotKey: CryptoKey;
}

export interface PushMessage {
  v: 1;
  c: number;
  n: string;
  t: number;
  i?: [string, string, string];
  e?: number;
}

const SALT = 'gloki-push-v1';
const PLAIN_BYTES = 480;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const SEALED_BYTES = IV_BYTES + PLAIN_BYTES + TAG_BYTES;
const ID_BYTES = 24;

const utf8 = (text: string) => new TextEncoder().encode(text);

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function deriveKeys(pass: string, communityId: string): Promise<PushKeys> {
  if (!pass) throw new Error('no reader pass');
  const ikm = await crypto.subtle.importKey('raw', utf8(pass), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const params = (use: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: utf8(SALT), info: utf8(`${communityId.toLowerCase()}|${use}`) });
  const [mailbox, sealKey, slotKey] = await Promise.all([
    crypto.subtle.deriveBits(params('mailbox'), ikm, 256),
    crypto.subtle.deriveKey(params('seal'), ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
    crypto.subtle.deriveKey(params('slot'), ikm, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  ]);
  return { mailbox: toBase64Url(new Uint8Array(mailbox)), sealKey, slotKey };
}

export function newMessage(c: number, t: number, more?: Pick<PushMessage, 'i' | 'e'>): PushMessage {
  const n = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
  return { v: 1, c, n, t, ...(more?.i ? { i: more.i } : {}), ...(more?.e === undefined ? {} : { e: more.e }) };
}

/** Seals a message for one mailbox. The issue's address is left out when the message would not fit with it. */
export async function seal(keys: PushKeys, msg: PushMessage): Promise<string> {
  let body = utf8(JSON.stringify(msg));
  if (body.length > PLAIN_BYTES) body = utf8(JSON.stringify({ ...msg, i: undefined }));
  if (body.length > PLAIN_BYTES) throw new Error('the message is too long');
  const plain = new Uint8Array(PLAIN_BYTES).fill(0x20);
  plain.set(body);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf8(keys.mailbox) }, keys.sealKey, plain);
  const sealed = new Uint8Array(SEALED_BYTES);
  sealed.set(iv);
  sealed.set(new Uint8Array(box), IV_BYTES);
  return toBase64Url(sealed);
}

function isNodeAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
  } catch {
    return false;
  }
}

const matches = (value: unknown, shape: RegExp): boolean => typeof value === 'string' && shape.test(value);

/** Opens a sealed message and checks its shape. Throws when it is not for these keys or not a message. */
export async function unseal(keys: PushKeys, sealed: string): Promise<PushMessage> {
  const bytes = fromBase64Url(sealed);
  if (bytes.length !== SEALED_BYTES) throw new Error('not a sealed message');
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.subarray(0, IV_BYTES), additionalData: utf8(keys.mailbox) },
    keys.sealKey,
    bytes.subarray(IV_BYTES),
  );
  const read: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain));
  if (!read || typeof read !== 'object') throw new Error('not a message');
  const { v, c, n, t, i, e } = read as Record<string, unknown>;
  if (v !== 1) throw new Error('unknown message version');
  if (typeof c !== 'number' || !Number.isInteger(c) || c < 1 || c > 255) throw new Error('bad message code');
  if (typeof n !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(n)) throw new Error('bad message id');
  if (typeof t !== 'number' || !Number.isSafeInteger(t)) throw new Error('bad message time');
  if (e !== undefined && (typeof e !== 'number' || !Number.isSafeInteger(e))) throw new Error('bad closing time');
  if (i !== undefined && !(Array.isArray(i) && i.length === 3 && isNodeAddress(i[0]) && matches(i[1], /^0x[0-9a-fA-F]{40}$/) && matches(i[2], /^0x[0-9a-fA-F]{64}$/))) {
    throw new Error('bad issue address');
  }
  const msg: PushMessage = { v: 1, c, n, t };
  if (i !== undefined) msg.i = i as [string, string, string];
  if (e !== undefined) msg.e = e;
  return msg;
}

async function idFor(keys: PushKeys, text: string): Promise<string> {
  const mac = await crypto.subtle.sign('HMAC', keys.slotKey, utf8(text));
  return toBase64Url(new Uint8Array(mac, 0, ID_BYTES));
}

/** The name of a scheduled message's place in its mailbox: one per issue and code, so scheduling again replaces. */
export function slotFor(keys: PushKeys, issueId: string, code: number): Promise<string> {
  return idFor(keys, `${issueId.toLowerCase()}|${code}`);
}

/** A collapse id: messages with the same one stand for each other. 32 characters, so it fits the Topic header. */
export function collapseFor(keys: PushKeys, scope: string): Promise<string> {
  return idFor(keys, scope.toLowerCase());
}
