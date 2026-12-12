// The ballot boxes' own timelock beacon, in drand's quicknet format
// (scheme "bls-unchained-g1-rfc9380": BLS12-381, signatures in G1, keys in G2).
//
// Every box holds one secret share. The beacon's public key is the sum of the
// boxes' public keys, and a round's signature is the sum of the boxes'
// signatures on that round: all boxes are needed, and no box alone can produce
// a round early. That is "both needed" for two boxes. A real drand network
// (any threshold, with a key ceremony) produces the same kind of key and
// signature, so it can replace this without touching ballots or the contract.
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { concat, utf8 } from './encoding.ts';
import { BallotError } from './errors.ts';

export const BEACON_SCHEME = 'bls-unchained-g1-rfc9380';

const sig = bls.shortSignatures;
const ROUND_DST = 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_';
// A separate domain for the proof that a box holds its key, so a round
// signature can never pass as one or the other way round.
const POSSESSION_DST = 'GLOKI_BALLOT_BOX_POP_BLS12381G1_XMD:SHA-256_SSWU_RO_V1_';

/** What a box publishes about its share. */
export interface BoxShare {
  /** The box's public key: a compressed G2 point, 96 bytes of hex. */
  public_key: string;
  /**
   * Proof that the box holds the secret for it, made over the key and the
   * schedule the box signs rounds on: a compressed G1 point, 48 bytes of hex.
   */
  possession: string;
}

/** When rounds are due: round 1 at `genesis_time`, then one every `period` seconds. */
export interface BeaconSchedule {
  genesis_time: number;
  period: number;
}

/** A beacon as tlock and drand clients describe one. */
export interface BeaconChain {
  hash: string;
  public_key: string;
  genesis_time: number;
  period: number;
  schemeID: string;
}

const g2 = (hex: string) => {
  try {
    const point = bls.G2.Point.fromBytes(hexToBytes(hex));
    point.assertValidity();
    return point;
  } catch (err) {
    throw new BallotError('bad-beacon', 'not a valid beacon public key', { cause: err });
  }
};

const g1 = (hex: string) => {
  try {
    const point = bls.G1.Point.fromBytes(hexToBytes(hex));
    point.assertValidity();
    return point;
  } catch (err) {
    throw new BallotError('bad-beacon', 'not a valid beacon signature', { cause: err });
  }
};

/** What a round's signature signs: sha256 of the round number as 8 big-endian bytes. */
function roundMessage(round: number): Uint8Array {
  if (!Number.isSafeInteger(round) || round < 1) throw new BallotError('invalid-argument', 'a round is a whole number from 1');
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(round));
  return sha256(bytes);
}

const roundPoint = (round: number) => sig.hash(roundMessage(round), utf8(ROUND_DST));

function assertSchedule(schedule: BeaconSchedule): void {
  const { genesis_time, period } = schedule;
  if (!Number.isSafeInteger(genesis_time) || genesis_time < 0 || !Number.isSafeInteger(period) || period < 1) {
    throw new BallotError('invalid-argument', 'a beacon needs a start time and a period in whole seconds');
  }
}

// The proof covers the schedule too. A box signs rounds by its own clock and
// schedule, so a share must not be usable with any other schedule: someone
// could then name a round that looks far off and is in fact already signed.
const possessionPoint = (publicKey: string, schedule: BeaconSchedule) =>
  sig.hash(concat(utf8(`${schedule.genesis_time}|${schedule.period}|`), hexToBytes(publicKey)), utf8(POSSESSION_DST));

/** A new secret share for a box. It never leaves the box. */
export const newBoxSecret = (): Uint8Array => bls.utils.randomSecretKey();

/** A box's share, for the schedule that box signs rounds on. */
export function boxShareOf(secret: Uint8Array, schedule: BeaconSchedule): BoxShare {
  assertSchedule(schedule);
  const public_key = bytesToHex(sig.getPublicKey(secret).toBytes());
  return { public_key, possession: bytesToHex(sig.sign(possessionPoint(public_key, schedule), secret).toBytes()) };
}

export function checkBoxShare(share: BoxShare, schedule: BeaconSchedule): boolean {
  try {
    assertSchedule(schedule);
    return sig.verify(g1(share.possession), possessionPoint(share.public_key, schedule), g2(share.public_key));
  } catch {
    return false;
  }
}

/**
 * The beacon of a set of boxes. Refuses a share without a valid proof of
 * possession: without that check, the last box to publish could pick a key that
 * cancels the others' and open every ballot alone. The beacon's hash covers
 * the summed key and the schedule, so pinning the hash pins both.
 */
export function beaconOf(shares: readonly BoxShare[], schedule: BeaconSchedule): BeaconChain {
  const { genesis_time, period } = schedule;
  assertSchedule(schedule);
  if (shares.length === 0) throw new BallotError('invalid-argument', 'a beacon needs at least one box');
  if (new Set(shares.map((s) => s.public_key)).size !== shares.length) throw new BallotError('bad-beacon', 'two boxes have the same key');
  for (const share of shares) {
    if (!checkBoxShare(share, schedule)) throw new BallotError('bad-beacon', 'a box did not prove that it holds its key on this schedule');
  }
  const sum = shares.map((s) => g2(s.public_key)).reduce((a, b) => a.add(b));
  const public_key = bytesToHex(sum.toBytes());
  const hash = bytesToHex(sha256(concat(utf8(`gloki-ballot-beacon/v1|${genesis_time}|${period}|${BEACON_SCHEME}|`), hexToBytes(public_key))));
  return { hash, public_key, genesis_time, period, schemeID: BEACON_SCHEME };
}

/** drand's public quicknet: the one outside beacon a device accepts. */
export const DRAND_QUICKNET: BeaconChain = {
  hash: '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971',
  public_key:
    '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a',
  genesis_time: 1692803367,
  period: 3,
  schemeID: BEACON_SCHEME,
};

/** When a round's signature is due, in seconds. */
export const roundTime = (chain: BeaconSchedule, round: number): number => chain.genesis_time + (round - 1) * chain.period;

/** The first round due at or after a time in seconds. */
export function firstRoundFrom(chain: BeaconSchedule, time: number): number {
  return Math.max(1, Math.ceil((time - chain.genesis_time) / chain.period) + 1);
}

/** One box's part of a round's signature. A box must not call this before the round is due. */
export const signRoundShare = (secret: Uint8Array, round: number): string => bytesToHex(sig.sign(roundPoint(round), secret).toBytes());

export function checkRoundShare(share: BoxShare, round: number, part: string): boolean {
  try {
    return sig.verify(g1(part), roundPoint(round), g2(share.public_key));
  } catch {
    return false;
  }
}

/** The round's signature from every box's part. */
export function combineRoundShares(parts: readonly string[]): string {
  if (parts.length === 0) throw new BallotError('invalid-argument', 'no signature parts');
  return bytesToHex(parts.map(g1).reduce((a, b) => a.add(b)).toBytes());
}

export function checkRoundSignature(chain: BeaconChain, round: number, signature: string): boolean {
  try {
    return sig.verify(g1(signature), roundPoint(round), g2(chain.public_key));
  } catch {
    return false;
  }
}
