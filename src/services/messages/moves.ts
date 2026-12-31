// The steps that move a session: opening a letter, opening a request, sealing a
// text. Each changes the stored state it is given and nothing else, so the
// engine runs it inside one `updateState` (store.ts): the session, the words and
// the place reached are written together or not at all. No network here.
import { isBlank } from '../../utils/plainText.ts';
import { fromHex, toHex } from '../crypto/index.ts';
import { MessageError, sameBytes, type Agent, type PersonKeys, type PublicKeys } from './crypto.ts';
import {
  deviceRecord, laterRecord, openLetter, plainMessage, readDeviceRecord, readPlain, sealFor, type DeviceRecord, type Letter, type Message,
} from './inner.ts';
import { OlmError, type Olm } from './olm.ts';
import { isHidden, length, parseNotes } from './rules.ts';
import type { AddRow, Device, DeviceState, Peer, SealedBody } from './store.ts';
import { MAX_REQUEST_CHARS } from './types.ts';

const low = (s: string): string => s.toLowerCase();

/** A conversation, as the store names it: `thread` in lower case. */
export interface Place { thread: string; me: string; peer: string }

export function newDevice(olm: Olm, now: number): Device {
  const { pickle, identity, fallback } = olm.new_device();
  return { pickle, identity: toHex(identity), fallback: toHex(fallback), version: 0, pending: true, madeAt: now, since: now };
}

/** What the card says about this device, as it stands here. The same words every time it is signed. */
export const recordOf = (me: Agent, device: Device, mine: PersonKeys): Uint8Array =>
  deviceRecord(me, device.version, fromHex(device.identity), fromHex(device.fallback), mine);

function held(d: DeviceState): Device {
  if (!d.device) throw new OlmError('state');
  return d.device;
}

export const peerOf = (d: DeviceState, agent: Agent): Peer =>
  (d.peers[low(agent)] ??= { record: null, sessions: [], changedAt: [] });

/** The other person's device: the latest record seen that their key `pub` signed. */
export function deviceOf(d: DeviceState, agent: Agent, pub: PublicKeys): DeviceRecord | null {
  const record = d.peers[low(agent)]?.record;
  return record ? readDeviceRecord(record, agent, pub) : null;
}

/** Takes a record in if it is later than the one held. Never an earlier one, whoever shows it. */
export function adopt(d: DeviceState, agent: Agent, pub: PublicKeys, seen: DeviceRecord | null, now: number): void {
  const before = deviceOf(d, agent, pub);
  const best = laterRecord(before, seen);
  if (!best || best === before) return;
  const peer = peerOf(d, agent);
  if (before && !sameBytes(before.identity, best.identity)) peer.changedAt.push(now);
  peer.record = toHex(best.bytes);
}

/** Olm turned it down, or what was inside does not belong here. Anything else says nothing about the message. */
const isFinal = (err: unknown): boolean =>
  (err instanceof OlmError && err.code === 'refused') || (err instanceof MessageError && err.code === 'cannot-open');

function openHeld(
  olm: Olm, d: DeviceState, c: Place, letter: Letter, pub: PublicKeys, read: (plain: Uint8Array) => Message, now: number,
): Message {
  const sender = letter.record && readDeviceRecord(letter.record, c.peer, pub);
  const peer = d.peers[low(c.peer)];
  const { sessions, value } = openLetter(
    olm, held(d).pickle, peer?.sessions ?? [], letter, sender && { identity: sender.identity, hex: toHex(sender.identity) }, read,
  );
  const known = deviceOf(d, c.peer, pub);
  const started = sessions.some((s) => !peer?.sessions.some((before) => before.id === s.id));
  peerOf(d, c.peer).sessions = sessions;
  adopt(d, c.peer, pub, sender, now);
  // From another device than the one held, under a number that is not later: that one stays, and the reader is told.
  if (started && known && sender && sender.version <= known.version && !sameBytes(sender.identity, known.identity)) {
    peerOf(d, c.peer).changedAt.push(now);
  }
  return value;
}

/** One message of the peer as it stands in the contract, with its outer layer opened. */
export interface Slot {
  /** Its place in the contract's list. */
  index: number;
  seq: number;
  epoch: number;
  hash: string;
  /** Null: the outer layer does not open, for good. */
  letter: Letter | null;
  /** The key of the peer that signed the epoch. */
  pub: PublicKeys;
}

/** Takes one message in. False: it was taken in already, here or in another tab. */
export function takeSlot(olm: Olm, d: DeviceState, add: AddRow, c: Place, slot: Slot, now: number): boolean {
  const thread = d.threads[c.thread];
  if (!thread || thread.next > slot.index) return false;
  const row = { thread: c.thread, mine: false, seq: slot.seq };
  let message: { sentAt: number; text: string } | null = null;
  const asked = d.asked[slot.hash];
  if (asked && low(asked.from) === low(c.peer) && low(asked.thread) === low(c.thread) && slot.seq === 1) {
    message = asked;
  } else if (slot.letter) {
    try {
      message = openHeld(olm, d, c, slot.letter, slot.pub, (plain) => readPlain(c, slot.seq, plain), now);
    } catch (err) {
      if (!isFinal(err)) throw err;
    }
  }
  moveOn(d, c.thread, slot);
  // Sent while they were blocked: the session moves, the words are not kept.
  if (isHidden(parseNotes(d.notes), c.peer, slot.seq)) return true;
  add(message ? { ...row, sentAt: message.sentAt, text: message.text } : { ...row, sentAt: 0 });
  return true;
}

export function moveOn(d: DeviceState, thread: string, to: { index: number; seq: number; epoch: number }): void {
  const t = d.threads[thread];
  if (!t || t.next > to.index) return;
  t.next = to.index + 1;
  t.fetched = Math.max(t.fetched, to.seq);
  t.epoch = Math.max(t.epoch, to.epoch);
}

/** Opens a request once and keeps its words by the hash of its envelope. Null: it is not one that can be shown. */
export function takeRequest(
  olm: Olm, d: DeviceState, c: Place, hash: string, letter: Letter, pub: PublicKeys, now: number,
): DeviceState['asked'][string] | null {
  if (d.asked[hash]) return d.asked[hash];
  try {
    const { sentAt, text } = openHeld(olm, d, c, letter, pub, (plain) => {
      const message = readPlain(c, 1, plain);
      if (isBlank(message.text) || length(message.text) > MAX_REQUEST_CHARS) throw new MessageError('cannot-open');
      return message;
    }, now);
    return (d.asked[hash] = { from: c.peer, thread: c.thread, text, sentAt });
  } catch (err) {
    if (isFinal(err)) return null;
    throw err;
  }
}

/**
 * Seals a text for a device, as the reader's message `seq`. The caller sends
 * nothing before this state is stored. `behind`: the contract holds messages of
 * the reader that this device did not send, so the sessions held may have been
 * used further than they show here: they only read from now on.
 */
export function sealText(
  olm: Olm, d: DeviceState, c: Place, message: Message, to: DeviceRecord, behind: boolean,
): SealedBody {
  const peer = peerOf(d, c.peer);
  if (behind) for (const session of peer.sessions) session.behind = true;
  const identity = toHex(to.identity);
  const plain = plainMessage(c, message);
  const { sessions, kind, body } = sealFor(olm, held(d).pickle, peer.sessions, to, identity, plain);
  peer.sessions = sessions;
  return { seq: message.seq, to: identity, kind, body: toHex(body), plainLength: plain.length };
}

/** The next fallback key. The one before it opens what was made with it until the time after. */
export function renewFallback(olm: Olm, d: DeviceState, now: number): void {
  const device = held(d);
  if (device.pending) return;
  const { pickle, fallback } = olm.next_fallback(device.pickle);
  Object.assign(device, { pickle, fallback: toHex(fallback), version: device.version + 1, pending: true, madeAt: now });
}
