// The inner layer of one-to-one messages: what Olm seals, and what goes with it
// so that the other side can open it. No network and no storage: a caller must
// store the sessions that come back in the same step as the words or the bytes
// they came with (engine.ts). The protocol is in docs/MESSAGES.md.
//
//   device record "GD" | 01 | version u32 | Olm identity key(32) | fallback key(32) | signature(64)  = 135 B
//   signed        "gloki-messages/device/1" | agent(20) | version u32 | identity(32) | fallback(32)
//   payload       02 | target tag(8) | kind u8 | device record of the sender(135; zeros for kind 1)
//                 | bodyLen u16 | Olm body | zeros
//   inside Olm    01 | thread(32) | sender(20) | recipient(20) | seq u32 | sentAt u32 | got u32
//                 | textLen u16 | UTF-8 text | zeros to at least 128 B
//
// The reader checks every field inside Olm against the place the message was
// read from, so these words cannot be passed off as others even by someone who
// holds the outer key. A payload's length depends on its text alone, not on the
// kind.
import { ed25519 } from '@noble/curves/ed25519.js';
import { padmeLength, utf8 } from '../crypto/index.ts';
import { exact, join, MessageError, readU32, sameBytes, u32, type Agent, type Conversation, type PersonKeys, type PublicKeys } from './crypto.ts';
import { OlmError, type Olm } from './olm.ts';

const MAX_DM_CHARS = 2000;
const MAX_DM_BYTES = 8000;

const RECORD = 135;
const RECORD_HEAD = Uint8Array.of(0x47, 0x44, 0x01);
const HEAD = 1 + 8 + 1 + RECORD + 2;
const PLAIN_HEAD = 1 + 32 + 20 + 20 + 4 + 4 + 4 + 2;
const MIN_PLAIN = 128;
/** What Olm adds at most: AES padding, the ratchet key and the MAC, and for kind 0 three more keys. */
const OLM_ADDS = 200;
/** An envelope adds 94 bytes and Conversation.send takes 8704. */
const MAX_PAYLOAD = 8610;

export interface Message { seq: number; sentAt: number; got: number; text: string }

// ─── Device records ────────────────────────────────────────────────────────

export interface DeviceRecord { version: number; identity: Uint8Array; fallback: Uint8Array; bytes: Uint8Array }

const signedPart = (agent: Uint8Array, version: number, keys: Uint8Array): Uint8Array =>
  join(utf8('gloki-messages/device/1'), agent, u32(version), keys);

/** What a person's key says about the one device that reads their messages. */
export function deviceRecord(
  agent: Agent, version: number, identity: Uint8Array, fallback: Uint8Array, mine: PersonKeys,
): Uint8Array {
  const keys = join(exact(identity, 32, 'bad-key'), exact(fallback, 32, 'bad-key'));
  const signature = ed25519.sign(signedPart(exact(agent, 20, 'bad-key'), version, keys), mine.signSecret);
  return join(RECORD_HEAD, u32(version), keys, signature);
}

/** Null when it is not signed by this person's key. */
export function readDeviceRecord(record: Uint8Array | string, agent: Agent, owner: PublicKeys): DeviceRecord | null {
  try {
    const b = exact(record, RECORD, 'bad-key').slice();
    if (!sameBytes(b.subarray(0, 3), RECORD_HEAD)) return null;
    const version = readU32(b, 3);
    const signed = signedPart(exact(agent, 20, 'bad-key'), version, b.subarray(7, 71));
    if (version < 1 || !ed25519.verify(b.subarray(71), signed, owner.signPublic, { zip215: false })) return null;
    return { version, identity: b.slice(7, 39), fallback: b.slice(39, 71), bytes: b };
  } catch {
    return null;
  }
}

/** Of two records of one person: the later one, and the first seen where the numbers are the same. */
export const laterRecord = (held: DeviceRecord | null, seen: DeviceRecord | null): DeviceRecord | null =>
  !held || (seen && seen.version > held.version) ? seen : held;

// ─── What Olm seals ────────────────────────────────────────────────────────

export function plainMessage(c: Conversation, msg: Message): Uint8Array {
  const text = utf8(msg.text);
  if ([...msg.text].length > MAX_DM_CHARS || text.length > MAX_DM_BYTES) throw new MessageError('too-long');
  const out = new Uint8Array(Math.max(MIN_PLAIN, PLAIN_HEAD + text.length));
  out.set(join(
    Uint8Array.of(1), exact(c.thread, 32, 'cannot-open'), exact(c.me, 20, 'cannot-open'), exact(c.peer, 20, 'cannot-open'),
    u32(msg.seq), u32(msg.sentAt), u32(msg.got), Uint8Array.of(text.length >>> 8, text.length & 0xff), text,
  ));
  return out;
}

/** Reads what Olm opened. `c.peer` must be who wrote it to `c.me`, as their message `seq` in this thread. */
export function readPlain(c: Conversation, seq: number, b: Uint8Array): Message {
  if (b.length >= 1 && b[0] !== 1) throw new MessageError('newer-app');
  const place = join(exact(c.thread, 32, 'cannot-open'), exact(c.peer, 20, 'cannot-open'), exact(c.me, 20, 'cannot-open'), u32(seq));
  if (b.length < MIN_PLAIN || !sameBytes(b.subarray(1, 1 + place.length), place)) throw new MessageError('cannot-open');
  const end = PLAIN_HEAD + ((b[85] << 8) | b[86]);
  if (end > b.length || b.subarray(end).some((x) => x !== 0)) throw new MessageError('cannot-open');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(b.subarray(PLAIN_HEAD, end));
  } catch (cause) {
    throw new MessageError('cannot-open', undefined, { cause });
  }
  // The other side's device is not ours: hold its text to the same limit.
  if ([...text].length > MAX_DM_CHARS) throw new MessageError('cannot-open');
  return { seq, sentAt: readU32(b, 77), got: readU32(b, 81), text };
}

// ─── The payload ───────────────────────────────────────────────────────────

export interface Letter { tag: Uint8Array; kind: number; record: Uint8Array | null; body: Uint8Array }

export const tagOf = (identity: Uint8Array): Uint8Array => identity.subarray(0, 8);

/** `plainLength`: of what Olm sealed, which decides the length alone. */
export function packLetter(to: Uint8Array, kind: number, record: Uint8Array, body: Uint8Array, plainLength: number): Uint8Array {
  const out = new Uint8Array(Math.min(MAX_PAYLOAD, padmeLength(HEAD + plainLength + OLM_ADDS)));
  if (HEAD + body.length > out.length) throw new MessageError('too-long');
  out.set(join(
    Uint8Array.of(2), tagOf(to), Uint8Array.of(kind), kind === 0 ? exact(record, RECORD, 'bad-key') : new Uint8Array(RECORD),
    Uint8Array.of(body.length >>> 8, body.length & 0xff), body,
  ));
  return out;
}

export function unpackLetter(b: Uint8Array): Letter {
  if (b.length >= 1 && b[0] !== 2) throw new MessageError('newer-app');
  if (b.length < HEAD || b[9] > 1) throw new MessageError('cannot-open');
  const end = HEAD + ((b[HEAD - 2] << 8) | b[HEAD - 1]);
  if (end > b.length || b.subarray(end).some((x) => x !== 0)) throw new MessageError('cannot-open');
  return { tag: b.slice(1, 9), kind: b[9], record: b[9] === 0 ? b.slice(10, 10 + RECORD) : null, body: b.slice(HEAD, end) };
}

// ─── Sessions ──────────────────────────────────────────────────────────────

/** One Olm session with a device of the other person. */
export interface HeldSession {
  id: string;
  /** The other device's identity key, in hex. */
  with: string;
  pickle: string;
  /** Rises with every step any session of this person takes. */
  used: number;
  /** `used` when something was last opened with it; 0: never. */
  received: number;
  /** The ledger holds more than this device sent: it must not send with it again, only read. */
  behind?: boolean;
}

const MAX_SESSIONS = 6;

const next = (list: readonly HeldSession[]): number => Math.max(0, ...list.map((s) => s.used)) + 1;

/** `one` in its place, and at most six: the one not used for longest goes. */
function keep(list: readonly HeldSession[], one: HeldSession): HeldSession[] {
  const out = [one, ...list.filter((s) => s.id !== one.id)].sort((a, b) => b.used - a.used);
  return out.slice(0, MAX_SESSIONS);
}

/** The session to write to a device with: the one it last wrote on, else the newest. */
export const sessionFor = (list: readonly HeldSession[], identity: string): HeldSession | null =>
  list.filter((s) => s.with === identity && !s.behind).sort((a, b) => b.received - a.received || b.used - a.used)[0] ?? null;

/** Seals for one device, on the session held with it or a new one. Store `sessions` before the body leaves. */
export function sealFor(
  olm: Olm, device: string, list: readonly HeldSession[], to: { identity: Uint8Array; fallback: Uint8Array }, identityHex: string, plain: Uint8Array,
): { sessions: HeldSession[]; kind: number; body: Uint8Array } {
  const held = sessionFor(list, identityHex);
  const pickle = held?.pickle ?? olm.start_session(device, to.identity, to.fallback);
  const sealed = olm.seal(pickle, plain);
  const session: HeldSession = {
    id: held?.id ?? olm.session_id(pickle), with: identityHex, pickle: sealed.session, used: next(list), received: held?.received ?? 0,
  };
  return { sessions: keep(list, session), kind: sealed.kind, body: sealed.body };
}

/**
 * Opens a letter written for this device. `read` checks what was inside and
 * throws when it is not what it should be: then no session has moved, as when
 * Olm refuses. `sender` is the writer's device by a record their key signed.
 */
export function openLetter<T>(
  olm: Olm, device: string, list: readonly HeldSession[], letter: Letter,
  sender: { identity: Uint8Array; hex: string } | null, read: (plain: Uint8Array) => T,
): { sessions: HeldSession[]; value: T } {
  const moved = (from: HeldSession | null, id: string, opened: { session: string; plaintext: Uint8Array }, by: string) => {
    const value = read(opened.plaintext);
    const at = next(list);
    const session: HeldSession = { id, with: by, pickle: opened.session, used: at, received: at, ...(from?.behind ? { behind: true } : {}) };
    return { sessions: keep(list, session), value };
  };
  if (letter.kind === 0) {
    const id = olm.session_id_of(letter.body);
    // A session held is only ever moved on. Made again from its first message it would repeat its keys.
    const held = list.find((s) => s.id === id);
    if (held) return moved(held, id, olm.open(held.pickle, 0, letter.body), held.with);
    if (!sender) throw new OlmError('refused');
    return moved(null, id, olm.answer_session(device, sender.identity, letter.body), sender.hex);
  }
  for (const held of [...list].sort((a, b) => b.used - a.used)) {
    let opened;
    try {
      opened = olm.open(held.pickle, 1, letter.body);
    } catch (err) {
      if (err instanceof OlmError && err.code === 'refused') continue;
      throw err;
    }
    return moved(held, held.id, opened, held.with);
  }
  throw new OlmError('refused');
}
