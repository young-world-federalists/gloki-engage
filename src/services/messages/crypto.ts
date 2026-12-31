// The outer layer of one-to-one messages, and the keys of a person. The words
// themselves are sealed by Olm first (inner.ts); this layer keeps them closed
// also if the curve Olm rests on is broken one day, and hides which devices
// write. The protocol is in docs/MESSAGES.md. No network and no storage here: pinning keys and remembering
// the highest epoch are the caller's work. Not checked by an outside expert.
//
//   root          20 random bytes, shown to the person as the recovery code
//   key record    "GM" | 01 | 01 | device public key record (1222) | Ed25519 public (32)   = 1258 B
//   key id        keccak256(key record)
//   conversation  sha256( lp("gloki/dm/v1/conversation") | lp(thread) | agentLo | agentHi )
//   epoch record  epoch u32 | creator(20) | keyCheck(32) | keyIdLo(32) | keyIdHi(32)
//                 | wrapLo(1178) | wrapHi(1178) | signature(64)                             = 2540 B
//   signed        lp("gloki/dm/v1/epoch") | lp(conversation) | epoch u32 | agentLo | agentHi | creator
//                 | keyIdLo | keyIdHi | keyCheck | sha256(wrapLo) | sha256(wrapHi)
//   message       content envelope of services/crypto; contract = thread, scope = "dm",
//                 author = sender, ref = recipient(20) | seq u32
//   payload       what Olm sealed, with what the reader needs to open it: inner.ts
//   intro         01 | thread(32) | key record(1258) | epoch 1(2540) | envelope             (request)
//                 02 | thread(32) | contract id(32)                                         (pointer)
import { ed25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import {
  CryptoError,
  contentEpoch,
  decryptContent,
  encryptContent,
  epochKeyCheck,
  fromHex,
  generateDeviceKey,
  newEpochSecret,
  parseDevicePublicKey,
  toHex,
  unwrapEpochSecret,
  utf8,
  wrapEpochSecret,
} from '../crypto/index.ts';

const ROOT_LENGTH = 20;
const DEVICE_RECORD = 1222;
const KEY_RECORD = 4 + DEVICE_RECORD + 32;
const WRAP = 1178;
export const EPOCH_RECORD = 4 + 20 + 32 + 32 + 32 + WRAP + WRAP + 64;
/** What Inbox.introduce stores at most. */
const MAX_INTRO = 8192;
/** What Conversation.send takes. */
const MIN_ENVELOPE = 90;
const MAX_ENVELOPE = 8704;
const NOTES_STEP = 2048;
const NOTES_MAX = 16384;
/** What the content module adds to the bytes we hand it unpadded: its envelope and a length. */
const NOTES_OVERHEAD = 94;

export type MessageErrorCode = 'cannot-open' | 'newer-app' | 'bad-code' | 'bad-key' | 'too-long';

export class MessageError extends Error {
  readonly code: MessageErrorCode;

  constructor(code: MessageErrorCode, message?: string, options?: ErrorOptions) {
    super(message ?? code, options);
    this.name = 'MessageError';
    this.code = code;
  }
}

export type Agent = string; // checksummed 0x address
export interface PersonKeys { record: Uint8Array; keyId: Uint8Array; encSecret: Uint8Array; signSecret: Uint8Array }
export interface PublicKeys { record: Uint8Array; keyId: Uint8Array; encPublic: Uint8Array; signPublic: Uint8Array }
/** `thread` is the 32 random bytes the first writer chose. */
export interface Conversation { thread: Uint8Array | string; me: Agent; peer: Agent }
export interface EpochRecord {
  epoch: number; creator: Agent; keyCheck: string; keyIdLo: string; keyIdHi: string;
  wrapLo: string; wrapHi: string; signature: string;
}
export interface OpenEpoch { epoch: number; secret: Uint8Array; keyIds: { me: string; peer: string } }

type Rng = (length: number) => Uint8Array;
const random: Rng = (length) => crypto.getRandomValues(new Uint8Array(length));

// ─── Bytes ─────────────────────────────────────────────────────────────────

export function join(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function u32(n: number): Uint8Array {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new RangeError('not a 32-bit number');
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, n);
  return out;
}

export const readU32 = (b: Uint8Array, at: number): number => new DataView(b.buffer, b.byteOffset).getUint32(at);
const lp = (b: Uint8Array): Uint8Array => join(Uint8Array.of(b.length >>> 8, b.length & 0xff), b);
export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** Bytes or hex of one length, or the error the caller's step calls for. */
export function exact(value: Uint8Array | string, length: number, code: MessageErrorCode): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = typeof value === 'string' ? fromHex(value) : value;
  } catch (cause) {
    throw new MessageError(code, undefined, { cause });
  }
  if (!(bytes instanceof Uint8Array) || bytes.length !== length) throw new MessageError(code);
  return bytes;
}

/** Turns whatever the content module or the curve threw into one of our codes. */
function failure(err: unknown, code: MessageErrorCode): MessageError {
  if (err instanceof MessageError) return err;
  const newer = err instanceof CryptoError && (err.code === 'unsupported-version' || err.code === 'unsupported-suite');
  return new MessageError(newer ? 'newer-app' : code, undefined, { cause: err });
}

/** The spelling of an address that agent ids have (EIP-55). */
function checksummed(address: Uint8Array): Agent {
  const lower = toHex(address).slice(2);
  const hash = toHex(keccak_256(utf8(lower))).slice(2);
  return `0x${[...lower].map((c, i) => (parseInt(hash[i], 16) >= 8 ? c.toUpperCase() : c)).join('')}`;
}

// ─── Recovery code ─────────────────────────────────────────────────────────

// Crockford base32: no I, L, O or U.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DATA_CHARS = 32;
const CHECK_CHARS = 4;

/** Multiplication in the field of 32 elements (x^5 + x^2 + 1). */
function times(a: number, b: number): number {
  let out = 0;
  for (; b; b >>= 1) {
    if (b & 1) out ^= a;
    a <<= 1;
    if (a & 32) a ^= 0b100101;
  }
  return out;
}

/**
 * Four check characters: the sums of d, d*x, d*x^2 and d*x^3 over the data
 * characters, with a different x for each position. No two positions weigh
 * alike, so any one or two wrong characters, a swap included, are always caught.
 */
function checkValues(data: number[]): number[] {
  const out = [0, 0, 0, 0];
  data.forEach((d, i) => {
    // 31 non-zero points, then one column (1, 0, 0, 1) for the 32nd position.
    const column = i < 31 ? [1, i + 1, times(i + 1, i + 1), times(times(i + 1, i + 1), i + 1)] : [1, 0, 0, 1];
    for (let j = 0; j < CHECK_CHARS; j++) out[j] ^= times(d, column[j]);
  });
  return out;
}

export function newRecoveryRoot(rng: Rng = random): Uint8Array {
  return rng(ROOT_LENGTH);
}

/** Nine groups of four, separated by spaces. */
export function formatRecoveryCode(root: Uint8Array): string {
  const bytes = exact(root, ROOT_LENGTH, 'bad-code');
  const data: number[] = [];
  let bits = 0;
  let held = 0;
  for (const byte of bytes) {
    held = ((held << 8) | byte) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      data.push((held >>> bits) & 31);
    }
  }
  const chars = [...data, ...checkValues(data)].map((v) => ALPHABET[v]).join('');
  return chars.match(/.{4}/g)!.join(' ');
}

/** Reads a typed or pasted code. Case, spaces, dashes, quotation marks and invisible characters do not matter; O reads as 0, I and L as 1. */
export function parseRecoveryCode(code: string): Uint8Array {
  const chars = code.replace(/[\s\p{P}\p{Cf}]/gu, '').toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
  const values = [...chars].map((c) => ALPHABET.indexOf(c));
  if (values.length !== DATA_CHARS + CHECK_CHARS || values.includes(-1)) throw new MessageError('bad-code');
  const data = values.slice(0, DATA_CHARS);
  if (checkValues(data).some((v, i) => v !== values[DATA_CHARS + i])) throw new MessageError('bad-code');
  const root = new Uint8Array(ROOT_LENGTH);
  let bits = 0;
  let held = 0;
  let at = 0;
  for (const value of data) {
    held = ((held << 5) | value) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      root[at++] = (held >>> bits) & 0xff;
    }
  }
  return root;
}

// ─── Person keys ───────────────────────────────────────────────────────────

const RECORD_HEAD = Uint8Array.of(0x47, 0x4d, 0x01, 0x01);
const derive = (root: Uint8Array, label: string): Uint8Array => hkdf(sha256, root, undefined, utf8(label), 32);

export async function personKeys(root: Uint8Array): Promise<PersonKeys> {
  exact(root, ROOT_LENGTH, 'bad-code');
  const seed = derive(root, 'gloki/dm/v1/enc');
  const device = await generateDeviceKey(() => seed.slice());
  const signSecret = derive(root, 'gloki/dm/v1/sign');
  const record = join(RECORD_HEAD, device.publicKey, ed25519.getPublicKey(signSecret));
  return { record, keyId: keccak_256(record), encSecret: device.secretKey, signSecret };
}

export function parseKeyRecord(record: Uint8Array | string): PublicKeys {
  let bytes: Uint8Array;
  try {
    bytes = typeof record === 'string' ? fromHex(record) : record;
  } catch (cause) {
    throw new MessageError('bad-key', undefined, { cause });
  }
  if (bytes.length < 4 || bytes[0] !== 0x47 || bytes[1] !== 0x4d) throw new MessageError('bad-key');
  if (bytes[2] !== 0x01 || bytes[3] !== 0x01) throw new MessageError('newer-app');
  if (bytes.length !== KEY_RECORD) throw new MessageError('bad-key');
  const encPublic = bytes.slice(4, 4 + DEVICE_RECORD);
  try {
    parseDevicePublicKey(encPublic);
  } catch (err) {
    throw failure(err, 'bad-key');
  }
  return { record: bytes.slice(), keyId: keccak_256(bytes), encPublic, signPublic: bytes.slice(4 + DEVICE_RECORD) };
}

/** The 30 digits to compare for one person: 5,000 rounds of SHA-256, five bytes to five digits. */
export function safetyDigits(agent: Agent, record: Uint8Array): string {
  let hash: Uint8Array = join(utf8('gloki/dm/v1/code'), exact(agent, 20, 'bad-key'), exact(record, KEY_RECORD, 'bad-key'));
  for (let i = 0; i < 5000; i++) hash = sha256(hash);
  let out = '';
  for (let i = 0; i < 30; i += 5) {
    const n = hash.subarray(i, i + 5).reduce((sum, byte) => sum * 256 + byte, 0);
    out += String(n % 100000).padStart(5, '0');
  }
  return out;
}

// ─── Epochs ────────────────────────────────────────────────────────────────

interface Pair { thread: Uint8Array; me: Uint8Array; peer: Uint8Array; lo: Uint8Array; hi: Uint8Array; meIsLo: boolean; id: Uint8Array }

function pairOf(c: Conversation): Pair {
  const thread = exact(c.thread, 32, 'cannot-open');
  const me = exact(c.me, 20, 'cannot-open');
  const peer = exact(c.peer, 20, 'cannot-open');
  if (sameBytes(me, peer)) throw new MessageError('cannot-open', 'a conversation needs two people');
  const meIsLo = toHex(me) < toHex(peer);
  const lo = meIsLo ? me : peer;
  const hi = meIsLo ? peer : me;
  const id = sha256(join(lp(utf8('gloki/dm/v1/conversation')), lp(thread), lo, hi));
  return { thread, me, peer, lo, hi, meIsLo, id };
}

interface EpochBytes { epoch: number; creator: Uint8Array; keyCheck: Uint8Array; keyIdLo: Uint8Array; keyIdHi: Uint8Array; wrapLo: Uint8Array; wrapHi: Uint8Array }

function epochFields(record: EpochRecord): EpochBytes & { signature: Uint8Array } {
  if (!Number.isInteger(record.epoch) || record.epoch < 1 || record.epoch > 0xffffffff) throw new MessageError('cannot-open');
  const field = (value: string, length: number) => exact(value, length, 'cannot-open');
  return {
    epoch: record.epoch,
    creator: field(record.creator, 20),
    keyCheck: field(record.keyCheck, 32),
    keyIdLo: field(record.keyIdLo, 32),
    keyIdHi: field(record.keyIdHi, 32),
    wrapLo: field(record.wrapLo, WRAP),
    wrapHi: field(record.wrapHi, WRAP),
    signature: field(record.signature, 64),
  };
}

const signedBytes = (p: Pair, e: EpochBytes): Uint8Array =>
  join(
    lp(utf8('gloki/dm/v1/epoch')), lp(p.id), u32(e.epoch), p.lo, p.hi, e.creator,
    e.keyIdLo, e.keyIdHi, e.keyCheck, sha256(e.wrapLo), sha256(e.wrapHi),
  );

/** A new epoch of the conversation, wrapped to both people and signed by `c.me`. */
export async function createEpoch(
  c: Conversation, epoch: number, mine: PersonKeys, theirs: PublicKeys, rng: Rng = random,
): Promise<{ record: EpochRecord; open: OpenEpoch }> {
  const p = pairOf(c);
  const my = parseKeyRecord(mine.record);
  try {
    const secret = newEpochSecret(rng);
    const wrap = (to: PublicKeys) => wrapEpochSecret({ ring: p.id, epoch, secret, recipient: to.encPublic }, rng);
    const [lo, hi] = p.meIsLo ? [my, theirs] : [theirs, my];
    const fields: EpochBytes = {
      epoch,
      creator: p.me,
      keyCheck: epochKeyCheck({ ring: p.id, epoch, secret }),
      keyIdLo: lo.keyId,
      keyIdHi: hi.keyId,
      wrapLo: await wrap(lo),
      wrapHi: await wrap(hi),
    };
    const signature = ed25519.sign(signedBytes(p, fields), mine.signSecret);
    return {
      record: {
        epoch,
        creator: checksummed(p.me),
        keyCheck: toHex(fields.keyCheck),
        keyIdLo: toHex(fields.keyIdLo),
        keyIdHi: toHex(fields.keyIdHi),
        wrapLo: toHex(fields.wrapLo),
        wrapHi: toHex(fields.wrapHi),
        signature: toHex(signature),
      },
      open: { epoch, secret, keyIds: { me: toHex(my.keyId), peer: toHex(theirs.keyId) } },
    };
  } catch (err) {
    throw failure(err, 'bad-key');
  }
}

/**
 * Checks an epoch's signature and opens this person's wrap. An epoch the other
 * person made must name the key pinned for them (`theirs`). One this person
 * signed opens whatever key it named for the other side, so history survives a
 * key change: before sending, compare `keyIds.peer` with the pinned key.
 */
export async function openEpoch(
  c: Conversation, record: EpochRecord, mine: PersonKeys, myPublic: PublicKeys, theirs: PublicKeys,
): Promise<OpenEpoch> {
  const p = pairOf(c);
  const e = epochFields(record);
  const byMe = sameBytes(e.creator, p.me);
  if (!byMe && !sameBytes(e.creator, p.peer)) throw new MessageError('cannot-open');
  let signed: boolean;
  try {
    signed = ed25519.verify(e.signature, signedBytes(p, e), byMe ? myPublic.signPublic : theirs.signPublic, { zip215: false });
  } catch (err) {
    throw failure(err, 'cannot-open');
  }
  if (!signed) throw new MessageError('cannot-open');
  const [myId, peerId] = p.meIsLo ? [e.keyIdLo, e.keyIdHi] : [e.keyIdHi, e.keyIdLo];
  if (!sameBytes(myId, myPublic.keyId) || !sameBytes(myId, keccak_256(mine.record))) throw new MessageError('bad-key');
  if (!byMe && !sameBytes(peerId, theirs.keyId)) throw new MessageError('bad-key');
  try {
    const opened = await unwrapEpochSecret({
      ring: p.id, wrap: p.meIsLo ? e.wrapLo : e.wrapHi, deviceSecretKey: mine.encSecret, keyCheck: e.keyCheck,
    });
    if (opened.epoch !== e.epoch) throw new MessageError('cannot-open');
    return { epoch: e.epoch, secret: opened.secret, keyIds: { me: toHex(myId), peer: toHex(peerId) } };
  } catch (err) {
    throw failure(err, 'cannot-open');
  }
}

/** The 2540 bytes the contracts keep. */
export function encodeEpoch(record: EpochRecord): string {
  const e = epochFields(record);
  return toHex(join(u32(e.epoch), e.creator, e.keyCheck, e.keyIdLo, e.keyIdHi, e.wrapLo, e.wrapHi, e.signature));
}

export function decodeEpoch(hex: string): EpochRecord {
  const b = exact(hex, EPOCH_RECORD, 'cannot-open');
  let at = 4;
  const take = (n: number) => b.subarray(at, (at += n));
  const epoch = readU32(b, 0);
  if (epoch < 1) throw new MessageError('cannot-open');
  return {
    epoch,
    creator: checksummed(take(20)),
    keyCheck: toHex(take(32)),
    keyIdLo: toHex(take(32)),
    keyIdHi: toHex(take(32)),
    wrapLo: toHex(take(WRAP)),
    wrapHi: toHex(take(WRAP)),
    signature: toHex(take(64)),
  };
}

// ─── Messages ──────────────────────────────────────────────────────────────

/** Where a message belongs: who wrote it, to whom, and as which of their messages. */
function contextOf(p: Pair, sender: Uint8Array, seq: number) {
  if (!sameBytes(sender, p.me) && !sameBytes(sender, p.peer)) throw new MessageError('cannot-open');
  if (seq < 1) throw new MessageError('cannot-open');
  const recipient = sameBytes(sender, p.me) ? p.peer : p.me;
  return { contract: p.thread, scope: 'dm', author: sender, ref: join(recipient, u32(seq)) };
}

/** Locks a payload written by `c.me` (inner.ts, already padded) under the epoch. */
export function sealMessage(c: Conversation, epoch: OpenEpoch, seq: number, payload: Uint8Array, rng: Rng = random): Uint8Array {
  const p = pairOf(c);
  try {
    return encryptContent(
      { ring: p.id, epoch: epoch.epoch, secret: epoch.secret, context: contextOf(p, p.me, seq), plaintext: payload, padding: 'none' },
      rng,
    );
  } catch (err) {
    throw failure(err, 'cannot-open');
  }
}

/** The payload of message `seq` by `sender`. What is in it is for inner.ts to check. */
export function openMessage(
  c: Conversation, epoch: OpenEpoch, sender: Agent, seq: number, envelope: Uint8Array | string,
): Uint8Array {
  try {
    const p = pairOf(c);
    if (contentEpoch(envelope) !== epoch.epoch) throw new MessageError('cannot-open');
    return decryptContent({
      ring: p.id, secret: epoch.secret, context: contextOf(p, exact(sender, 20, 'cannot-open'), seq), envelope,
    });
  } catch (err) {
    throw failure(err, 'cannot-open');
  }
}

/** The epoch an envelope says it was sealed under, to know which to open. */
export const messageEpoch = (envelope: Uint8Array | string): number => {
  try {
    return contentEpoch(envelope);
  } catch (err) {
    throw failure(err, 'cannot-open');
  }
};

// ─── Notes ─────────────────────────────────────────────────────────────────

const notesInput = (root: Uint8Array, cardId: string, version: number) => {
  const id = exact(cardId, 32, 'cannot-open');
  return {
    ring: id,
    secret: derive(exact(root, ROOT_LENGTH, 'bad-code'), 'gloki/dm/v1/notes'),
    // The content module wants an author. The key is the person's own, so the card and version say enough.
    context: { contract: id, scope: 'dm-notes', author: new Uint8Array(20), ref: u32(version) },
  };
};

/** The blocked, declined and paused list for the own card: 2, 4 and so on up to 16 KB, whatever it holds. */
export function sealNotes(root: Uint8Array, cardId: string, version: number, json: string, rng: Rng = random): string {
  const text = utf8(json);
  const size = Math.ceil((NOTES_OVERHEAD + 5 + text.length) / NOTES_STEP) * NOTES_STEP;
  if (size > NOTES_MAX) throw new MessageError('too-long');
  const plaintext = new Uint8Array(size - NOTES_OVERHEAD);
  plaintext.set(join(Uint8Array.of(1), u32(text.length), text));
  return toHex(encryptContent({ ...notesInput(root, cardId, version), epoch: 1, plaintext, padding: 'none' }, rng));
}

export function openNotes(root: Uint8Array, cardId: string, version: number, sealed: string): string {
  try {
    const b = decryptContent({ ...notesInput(root, cardId, version), envelope: sealed });
    if (b.length >= 1 && b[0] !== 1) throw new MessageError('newer-app');
    const end = b.length >= 5 ? 5 + readU32(b, 1) : Infinity;
    if (end > b.length) throw new MessageError('cannot-open');
    return new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(5, end));
  } catch (err) {
    throw failure(err, 'cannot-open');
  }
}

// ─── The copy ──────────────────────────────────────────────────────────────

/** What fits in one chunk of the copy (Backup.sol) before it is locked. */
export const CHUNK_ROOM = NOTES_MAX - NOTES_OVERHEAD - 4;

const copyInput = (root: Uint8Array, contract: string, index: number) => {
  const id = exact(contract, 32, 'cannot-open');
  return {
    ring: id,
    secret: derive(exact(root, ROOT_LENGTH, 'bad-code'), 'gloki/dm/v1/copy'),
    context: { contract: id, scope: 'dm-copy', author: new Uint8Array(20), ref: u32(index) },
  };
};

/** One chunk of the locked copy, bound to its contract and place: 2, 4 and so on up to 16 KB. */
export function sealChunk(root: Uint8Array, contract: string, index: number, lines: Uint8Array, rng: Rng = random): string {
  const size = Math.ceil((NOTES_OVERHEAD + 4 + lines.length) / NOTES_STEP) * NOTES_STEP;
  if (size > NOTES_MAX) throw new MessageError('too-long');
  const plaintext = new Uint8Array(size - NOTES_OVERHEAD);
  plaintext.set(join(u32(lines.length), lines));
  return toHex(encryptContent({ ...copyInput(root, contract, index), epoch: 1, plaintext, padding: 'none' }, rng));
}

export function openChunk(root: Uint8Array, contract: string, index: number, sealed: string): Uint8Array {
  try {
    const b = decryptContent({ ...copyInput(root, contract, index), envelope: sealed });
    const end = b.length >= 4 ? 4 + readU32(b, 0) : Infinity;
    if (end > b.length) throw new MessageError('cannot-open');
    return b.slice(4, end);
  } catch (err) {
    throw failure(err, 'cannot-open');
  }
}

// ─── Intros ────────────────────────────────────────────────────────────────

export interface RequestIntro { thread: string; keyRecord: string; epoch1: string; envelope: string }
export interface PointerIntro { thread: string; contract: string }
export type Intro = ({ kind: 'request' } & RequestIntro) | ({ kind: 'pointer' } & PointerIntro);

const REQUEST_HEAD = 1 + 32 + KEY_RECORD + EPOCH_RECORD;

export function packRequest({ thread, keyRecord, epoch1, envelope }: RequestIntro): string {
  const body = typeof envelope === 'string' ? fromHex(envelope) : envelope;
  if (REQUEST_HEAD + body.length > MAX_INTRO) throw new MessageError('too-long');
  return toHex(join(
    Uint8Array.of(1),
    exact(thread, 32, 'cannot-open'),
    exact(keyRecord, KEY_RECORD, 'bad-key'),
    exact(epoch1, EPOCH_RECORD, 'cannot-open'),
    body,
  ));
}

export function packPointer({ thread, contract }: PointerIntro): string {
  return toHex(join(Uint8Array.of(2), exact(thread, 32, 'cannot-open'), exact(contract, 32, 'cannot-open')));
}

/**
 * Reads what a stranger put in the inbox. Only the shape is checked here; keys,
 * signature and text are checked by opening them. Never throws.
 */
export function unpackIntro(data: string): Intro | null {
  try {
    if (data.length > 2 + 2 * MAX_INTRO) return null;
    const b = fromHex(data);
    const thread = toHex(b.subarray(1, 33));
    if (b[0] === 2 && b.length === 65) return { kind: 'pointer', thread, contract: toHex(b.subarray(33)) };
    const length = b.length - REQUEST_HEAD;
    if (b[0] !== 1 || length < MIN_ENVELOPE || length > MAX_ENVELOPE) return null;
    const epochAt = 33 + KEY_RECORD;
    if (readU32(b, epochAt) !== 1) return null;
    return {
      kind: 'request',
      thread,
      keyRecord: toHex(b.subarray(33, epochAt)),
      epoch1: toHex(b.subarray(epochAt, REQUEST_HEAD)),
      envelope: toHex(b.subarray(REQUEST_HEAD)),
    };
  } catch {
    return null;
  }
}
