// The timelock beacon ballots are sealed to: a drand network, described and
// checked exactly as drand does it.
//
// The ballot boxes run the drand daemon between themselves (scheme
// "bls-unchained-g1-rfc9380": BLS12-381, signatures in G1, keys in G2), with a
// threshold their stewards set at the key ceremony. For two boxes that is 2 of
// 2: neither can produce a round alone. The public drand network "quicknet"
// uses the same scheme, so it can stand in for the boxes without touching
// ballots or the contract.
//
// Nothing here holds a secret: this file only describes a chain, tells when a
// round is due, and checks a round's signature against the chain's public key.
import { bls12_381 as bls } from '@noble/curves/bls12-381.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { concat, utf8 } from './encoding.ts';
import { BallotError } from './errors.ts';

/** The one scheme a device seals to. tlock needs an unchained scheme: a round's signature must not depend on the round before. */
export const BEACON_SCHEME = 'bls-unchained-g1-rfc9380';

const sig = bls.shortSignatures;
const ROUND_DST = 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_';

/** When rounds are due: round 1 at `genesis_time`, then one every `period` seconds. */
export interface BeaconSchedule {
  genesis_time: number;
  period: number;
}

/**
 * A drand chain, with the fields of drand's own chain info (`/<hash>/info`).
 * `hash` is drand's chain hash: it covers the key, the schedule, the genesis
 * seed and the beacon id, so pinning the hash pins all of them.
 */
export interface BeaconChain extends BeaconSchedule {
  hash: string;
  /** The network's public key: a compressed G2 point, 96 bytes of hex. */
  public_key: string;
  schemeID: string;
  /** drand's genesis seed (the hash of the first group file), 32 bytes of hex. */
  group_hash: string;
  /** drand's beacon id, "quicknet" for example. */
  beacon_id: string;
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

const isHex = (v: unknown, bytes: number): v is string => typeof v === 'string' && new RegExp(`^[0-9a-f]{${bytes * 2}}$`).test(v);

/** What a chain is, without its hash: enough to work the hash out. */
export type BeaconChainInfo = Omit<BeaconChain, 'hash' | 'schemeID'> & { schemeID?: string };

/**
 * drand's chain hash (common/chain/info.go, `Info.Hash`): sha256 over the
 * period (4 bytes), the genesis time (8 bytes), the public key, the genesis
 * seed and, unless it is "default", the beacon id. The scheme is not part of
 * it, which is why a device also insists on BEACON_SCHEME.
 */
export function chainHashOf(info: BeaconChainInfo): string {
  const { genesis_time, period, public_key, group_hash, beacon_id } = info;
  const ok =
    Number.isSafeInteger(genesis_time) && genesis_time >= 0 &&
    Number.isSafeInteger(period) && period >= 1 && period <= 0xffffffff &&
    isHex(public_key, 96) && isHex(group_hash, 32) &&
    typeof beacon_id === 'string' && beacon_id.length <= 128;
  if (!ok) throw new BallotError('bad-beacon', 'not a drand chain description');
  const head = new Uint8Array(12);
  const view = new DataView(head.buffer);
  view.setUint32(0, period);
  view.setBigInt64(4, BigInt(genesis_time));
  const id = beacon_id === '' || beacon_id === 'default' ? new Uint8Array() : utf8(beacon_id);
  return bytesToHex(sha256(concat(head, hexToBytes(public_key), hexToBytes(group_hash), id)));
}

/** A chain from its description, with the hash worked out here. Refuses a key that is not a point of the curve. */
export function beaconChainOf(info: BeaconChainInfo): BeaconChain {
  if (info.schemeID !== undefined && info.schemeID !== BEACON_SCHEME) throw new BallotError('bad-beacon', `a ballot beacon must use the scheme ${BEACON_SCHEME}`);
  const hash = chainHashOf(info);
  g2(info.public_key);
  return {
    hash,
    public_key: info.public_key,
    genesis_time: info.genesis_time,
    period: info.period,
    schemeID: BEACON_SCHEME,
    group_hash: info.group_hash,
    beacon_id: info.beacon_id,
  };
}

/** Whether a chain's own hash is the one its values make, and its scheme the one a device seals to. */
export function isConsistentChain(chain: BeaconChain): boolean {
  try {
    const made = beaconChainOf(chain);
    return made.hash === chain.hash && chain.schemeID === BEACON_SCHEME;
  } catch {
    return false;
  }
}

/** drand's public quicknet: the outside beacon a community may allow as a fallback. */
export const DRAND_QUICKNET: BeaconChain = {
  hash: '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971',
  public_key:
    '83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a',
  genesis_time: 1692803367,
  period: 3,
  schemeID: BEACON_SCHEME,
  group_hash: 'f477d5c89f21a17c863a7f937c6a6d15859414d2be09cd448d4279af331c5d3e',
  beacon_id: 'quicknet',
};

/** When a round's signature is due, in seconds. */
export const roundTime = (chain: BeaconSchedule, round: number): number => chain.genesis_time + (round - 1) * chain.period;

/** The first round due at or after a time in seconds. */
export function firstRoundFrom(chain: BeaconSchedule, time: number): number {
  return Math.max(1, Math.ceil((time - chain.genesis_time) / chain.period) + 1);
}

/** The curve point a round's signature signs. */
export const roundPoint = (round: number) => sig.hash(roundMessage(round), utf8(ROUND_DST));

/** Whether `signature` is the chain's signature of `round`. */
export function checkRoundSignature(chain: BeaconChain, round: number, signature: string): boolean {
  try {
    return sig.verify(g1(signature), roundPoint(round), g2(chain.public_key));
  } catch {
    return false;
  }
}
