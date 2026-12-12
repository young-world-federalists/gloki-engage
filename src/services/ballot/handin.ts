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
// What this does not stop: the two boxes comparing notes; a box that departs
// from these rules (one that passes a ballot on alone); anyone who watches
// the voter's own network.
import { ENCAPSULATION_LENGTH, PUBLIC_KEY_LENGTH, generateKeyPair, openBase, publicKeyOf, sealBase } from '../crypto/hpke.ts';
import { concat, fromBase64Url, fromUtf8, toBase64Url, utf8 } from './encoding.ts';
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
}

export const trimBoxUrl = (url: string): string => url.replace(/\/+$/, '');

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
    && typeof v.sealed === 'string' && v.sealed.length <= MAX_SEALED_LENGTH && /^[A-Za-z0-9_-]+$/.test(v.sealed);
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
  return { contract: value.contract, poll_id: value.poll_id, to: trimBoxUrl(value.to), sealed: value.sealed };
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
