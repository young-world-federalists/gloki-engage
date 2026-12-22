// Handing a ballot in so that no single box learns both who sent it and what
// it is, and so that the time it reaches the ledger tells nothing.
//
// The device seals its ballot code to one box (the opener) and gives the
// sealed text to another (the carrier). The carrier sees the sender's network
// address and cannot read the ballot. The opener reads the ballot and sees
// only the carrier. Neither acts the moment a ballot comes: a carrier passes
// on what it holds at set times, shuffled, and an opener hands ballots in
// together, a few at a time, so a ballot's time on the ledger does not show
// when its voter was online.
//
// The seal is HPKE (RFC 9180) in base mode with X-Wing, HKDF-SHA256 and
// ChaCha20-Poly1305, as in ../crypto/hpke.ts. Hybrid, because a sealed ballot
// recorded today and opened by a later machine would tie an address to a vote.
//
// A carrier cannot read what it carries, so it could be handed junk: by a
// stranger filling its room, or by the other box, to make a group of one real
// ballot and two of its own. So each sealed ballot comes with a ticket: a
// second proof from the same roll, for a scope of its own, bound to the
// sealed text it comes with. A carrier keeps one sealed ballot per ticket, and
// a ticket's serial number cannot be tied to the ballot's.
//
// A ticket names the one sealed text its carrier takes, and no other
// (ticketsFor). The carrier gets the ticket from the voter's own address, and
// it is also the box the voter's OTHER sealed text is sealed to: that text
// reaches it later through the other box. A ticket that named both texts
// would tell the carrier which arriving text belongs to which address, and it
// can open that one. So a device makes one ticket per carrier.
//
// And the boxes and the device must be talking about the same vote. The
// device reads the vote from the organizer's node, and so do the boxes; a
// node that told one voter something else (another roll, another scope)
// could pick that voter's ballot out at the box that believed it. So before
// it makes a ballot the device asks every box for the digest of the vote as
// the box read it (voteDigest), and makes none unless they all match its own.
//
// What this does not stop: the two boxes comparing notes; anyone who watches
// the voter's own network.
import { ENCAPSULATION_LENGTH, PUBLIC_KEY_LENGTH, generateKeyPair, openBase, publicKeyOf, sealBase } from '../crypto/hpke.ts';
import type { Poll } from './ballot.ts';
import { concat, fromBase64Url, fromHex, fromUtf8, fromWord, keccak, SNARK_FIELD, toBase64Url, toHex, utf8, word } from './encoding.ts';
import { BallotError } from './errors.ts';

/** When boxes act on what they hold. Every box of a network keeps the same rules. */
export interface HandinRules {
  /** Seconds between collections, counted back from the last one. */
  period: number;
  /** The last collection is this long before the close; after it a ballot is passed on and handed in at once. */
  margin: number;
  /** An opener hands in this long after a collection, when the carriers' ballots have come. */
  grace: number;
  /** Before the last collection an opener hands in only this many ballots or more together. */
  least: number;
}

export const HANDIN_RULES: HandinRules = { period: 3600, margin: 600, grace: 60, least: 3 };

const INFO = utf8('gloki-ballot-handin-1');
const PASS_PREFIX = 'gloki-ballot-pass-1.';
/**
 * Sealed ballots are padded to a multiple of this. One poll's ballot codes differ in length by a few
 * characters (numbers written without leading zeros), so they all pad to the same size unless a
 * poll's codes happen to lie at a multiple of it.
 */
const PAD = 4096;
/** Largest sealed text a box takes: the longest ballot code (8192 characters), padded, with X-Wing's 1120 bytes and the tag, in base64. */
const MAX_SEALED_LENGTH = 18_000;

/** A ballot on its way: readable by the box at `to` only. */
export interface PassedBallot {
  contract: string;
  poll_id: number;
  /** The opener's address. */
  to: string;
  /** base64url: the encapsulated key, then the ciphertext. */
  sealed: string;
  /** From the device to a carrier: the voter's ticket. A carrier never passes it on. */
  ticket?: HandinTicket;
}

/**
 * Proof that a sealed ballot comes from someone on the roll, one per voter,
 * poll and carrier: a membership proof for the poll's ticket scope
 * (ticketScope), bound to the hash of the sealed text this carrier takes. It
 * says nothing the ballot's own proof says, and nothing about the text the
 * voter gave the other carrier (ticketsFor).
 */
export interface HandinTicket {
  root: string;
  nullifier: string;
  points: string[];
  /** keccak256 of the sealed text the ticket is for (envelopeHash). A list, as boxes read it; a device names one. */
  envelopes: string[];
}

export const trimBoxUrl = (url: string): string => url.replace(/\/+$/, '');

// ─── Tickets ────────────────────────────────────────────────────────────────

/** The scope of a poll's tickets: not the poll's own, so a ticket's serial number and the ballot's cannot be matched. */
export const ticketScope = (pollScope: bigint): bigint => fromWord(keccak(concat(word(pollScope), utf8('gloki-handin-ticket-1')))) >> 8n;

/** What a carrier knows a sealed text by. */
export const envelopeHash = (sealed: string): string => toHex(keccak(utf8(sealed)));

/** The value a ticket's proof is bound to: the sealed texts it covers. */
export const ticketMessage = (envelopes: readonly string[]): bigint => fromWord(keccak(concat(...envelopes.map((h) => fromHex(h)))));

/** What a ticket's proof gives: a membership proof for `message` under the poll's ticket scope. */
export interface TicketProof {
  root: bigint;
  nullifier: bigint;
  points: readonly bigint[];
}

/**
 * The tickets for a ballot's sealed texts, one per carrier: each names the
 * text that carrier takes and nothing else. `sealed` maps a carrier to what
 * it is handed; `prove` makes the membership proof for a message under the
 * poll's ticket scope. Never one ticket for all: the text handed to one
 * carrier is sealed to another, and a carrier that knew the hash of the text
 * sealed to itself could tie it, when it arrives, to the address its ticket
 * came from.
 */
export async function ticketsFor<C extends string>(
  sealed: Readonly<Record<C, PassedBallot>>,
  prove: (message: bigint) => Promise<TicketProof>,
): Promise<Record<C, PassedBallot>> {
  const out = {} as Record<C, PassedBallot>;
  for (const carrier of Object.keys(sealed) as C[]) {
    const envelopes = [envelopeHash(sealed[carrier].sealed)];
    const proof = await prove(ticketMessage(envelopes));
    out[carrier] = { ...sealed[carrier], ticket: { root: proof.root.toString(), nullifier: proof.nullifier.toString(), points: proof.points.map(String), envelopes } };
  }
  return out;
}

const decimal = (v: unknown): v is string => typeof v === 'string' && /^(0|[1-9][0-9]{0,77})$/.test(v) && BigInt(v) < SNARK_FIELD;

function isTicket(value: unknown): value is HandinTicket {
  const t = value as Partial<HandinTicket> | null;
  return !!t && typeof t === 'object'
    && decimal(t.root) && decimal(t.nullifier)
    && Array.isArray(t.points) && t.points.length === 8 && t.points.every((p) => typeof p === 'string' && /^(0|[1-9][0-9]{0,77})$/.test(p))
    && Array.isArray(t.envelopes) && t.envelopes.length >= 1 && t.envelopes.length <= 8 && t.envelopes.every((h) => typeof h === 'string' && /^0x[0-9a-f]{64}$/.test(h));
}

// ─── The vote everyone must agree on ────────────────────────────────────────

/**
 * The digest of a vote as one reader read it: everything a ballot is made
 * for and checked against. A device and every box compare theirs before the
 * device makes a ballot.
 */
export function voteDigest(contract: string, poll: Poll, root: bigint, subject: string): string {
  const what = [
    contract.toLowerCase(), poll.id, subject, root.toString(), poll.scope.toString(), poll.kind, poll.labels, poll.credits,
    poll.min_roll, poll.closes_at, poll.opening_ends_at, poll.timelock.chain.hash, poll.timelock.round,
  ];
  return toHex(keccak(utf8(JSON.stringify(what))));
}

/**
 * Whether the boxes read the vote as the device did: `agree` when every box
 * that answered has the device's digest and at least one answered, `differ`
 * when any has another, `unknown` when none answered.
 */
export function agreement(digests: readonly (string | null)[], mine: string): 'agree' | 'differ' | 'unknown' {
  const said = digests.filter((d): d is string => d !== null);
  if (said.some((d) => d !== mine)) return 'differ';
  return said.length > 0 ? 'agree' : 'unknown';
}

/** A box's hand-in key pair; the secret stays in the box's folder. */
export function newHandinKey(): { secretKey: string; publicKey: string } {
  const pair = generateKeyPair();
  return { secretKey: toBase64Url(pair.secretKey), publicKey: toBase64Url(pair.publicKey) };
}

export const handinPublicKey = (secretKey: string): string => toBase64Url(publicKeyOf(fromBase64Url(secretKey)));

/** Whether `key` has the form of a box's public hand-in key. */
export function isHandinKey(key: unknown): key is string {
  if (typeof key !== 'string') return false;
  try {
    return fromBase64Url(key).length === PUBLIC_KEY_LENGTH;
  } catch {
    return false;
  }
}

// The seal is bound to the ballot it was made for and the box it was made to: a carrier cannot move it to another.
const bound = (contract: string, pollId: number, to: string): Uint8Array => utf8(`${contract.toLowerCase()}\n${pollId}\n${trimBoxUrl(to)}`);

/** Seals a ballot code to the box at `to`, whose public hand-in key is `toKey`. */
export function sealForBox(contract: string, pollId: number, to: string, toKey: string, code: string): PassedBallot {
  if (!isHandinKey(toKey)) throw new BallotError('invalid-argument', 'that box has no usable hand-in key');
  const text = utf8(code);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, text.length);
  const padded = new Uint8Array(Math.ceil((4 + text.length) / PAD) * PAD);
  padded.set(length, 0);
  padded.set(text, 4);
  const { enc, ciphertext } = sealBase(fromBase64Url(toKey), INFO, bound(contract, pollId, to), padded);
  return { contract, poll_id: pollId, to: trimBoxUrl(to), sealed: toBase64Url(concat(enc, ciphertext)) };
}

/** Whether `value` has the form of a ballot on its way. Says nothing about who can open it. */
export function isPassedBallot(value: unknown): value is PassedBallot {
  const v = value as Partial<PassedBallot> | null;
  return !!v && typeof v === 'object'
    && typeof v.contract === 'string' && /^0x[0-9a-f]{64}$/.test(v.contract)
    && Number.isSafeInteger(v.poll_id) && (v.poll_id as number) > 0
    && typeof v.to === 'string' && v.to.length <= 256 && /^https?:\/\/[^\s]+$/.test(v.to)
    && typeof v.sealed === 'string' && v.sealed.length <= MAX_SEALED_LENGTH && /^[A-Za-z0-9_-]+$/.test(v.sealed)
    && (v.ticket === undefined || isTicket(v.ticket));
}

/** Opens a ballot sealed to this box. Null when it was not: sealed to another box, moved, or damaged. */
export function openPassed(secretKey: string, passed: PassedBallot): string | null {
  try {
    const bytes = fromBase64Url(passed.sealed);
    if (bytes.length <= ENCAPSULATION_LENGTH) return null;
    const padded = openBase(bytes.subarray(0, ENCAPSULATION_LENGTH), fromBase64Url(secretKey), INFO, bound(passed.contract, passed.poll_id, passed.to), bytes.subarray(ENCAPSULATION_LENGTH));
    if (padded.length < 4) return null;
    const length = new DataView(padded.buffer, padded.byteOffset, 4).getUint32(0);
    if (length > padded.length - 4) return null;
    return fromUtf8(padded.subarray(4, 4 + length));
  } catch {
    return null;
  }
}

/** A ballot on its way as one line of text, for handing in by hand. */
export const encodePassCode = (passed: PassedBallot): string => PASS_PREFIX + toBase64Url(utf8(JSON.stringify(passed)));

export const isPassCode = (text: string): boolean => text.trim().startsWith(PASS_PREFIX);

export function decodePassCode(text: string): PassedBallot {
  const fail = () => new BallotError('malformed', 'this is not a sealed ballot');
  const code = text.trim();
  if (!code.startsWith(PASS_PREFIX)) throw fail();
  let value: unknown;
  try {
    value = JSON.parse(fromUtf8(fromBase64Url(code.slice(PASS_PREFIX.length))));
  } catch {
    throw fail();
  }
  if (!isPassedBallot(value)) throw fail();
  return { contract: value.contract, poll_id: value.poll_id, to: trimBoxUrl(value.to), sealed: value.sealed, ...(value.ticket ? { ticket: value.ticket } : {}) };
}

// ─── When ───────────────────────────────────────────────────────────────────

/** The last collection of a poll. From then on nothing waits. */
export const lastCollection = (closesAt: number, rules: HandinRules = HANDIN_RULES): number => closesAt - rules.margin;

/**
 * The collection that takes what arrives at `at`: the first one at or after
 * it. Collections are `period` apart, counted back from the last. What
 * arrives after the last collection is due at once.
 */
export function collectionFor(closesAt: number, at: number, rules: HandinRules = HANDIN_RULES): number {
  const last = lastCollection(closesAt, rules);
  if (at >= last) return at;
  return last - Math.floor((last - at) / rules.period) * rules.period;
}

/**
 * What an opener does at `at`. `considered` is when it last looked at this
 * poll (0 for never). After the last collection: 'all', it hands in whatever
 * it holds, whenever. Before: once after each collection it looks ('enough'),
 * and hands in only if it holds `least` ballots or more; fewer wait for the
 * next collection, also when more arrive in between. Otherwise 'wait'.
 */
export function openerTurn(closesAt: number, at: number, considered: number, rules: HandinRules = HANDIN_RULES): 'all' | 'enough' | 'wait' {
  const last = lastCollection(closesAt, rules);
  if (at >= last + rules.grace) return 'all';
  // The latest collection whose grace has passed.
  const due = last - Math.ceil((last - (at - rules.grace)) / rules.period) * rules.period;
  return considered < due + rules.grace ? 'enough' : 'wait';
}

/** The latest a ballot handed to a box at `at` is on the ledger, if the boxes do their part. */
export const onLedgerBy = (closesAt: number, at: number, rules: HandinRules = HANDIN_RULES): number =>
  Math.max(at, lastCollection(closesAt, rules)) + rules.grace;

/** A fair shuffle (Fisher-Yates, with the system's randomness and no modulo bias). */
export function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function below(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const word = new Uint32Array(1);
  do crypto.getRandomValues(word);
  while (word[0] >= limit);
  return word[0] % n;
}
