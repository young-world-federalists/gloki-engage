// Sealing a ballot's choices to a future beacon round with drand's tlock
// (identity-based encryption to the round number; tlock-js, unchanged). Nobody
// can read a sealed ballot before the beacon signs that round, and anyone can
// once it has: with the standard tlock tools too, not only this code.
import { timelockDecrypt, timelockEncrypt, type ChainClient } from 'tlock-js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { beaconOf, checkRoundSignature, DRAND_QUICKNET, roundTime, type BeaconChain, type BoxShare } from './beacon.ts';
import { fromUtf8, utf8 } from './encoding.ts';
import { BallotError } from './errors.ts';

/** Where a poll's ballots are sealed to. Stored in the poll as JSON. */
export interface Timelock {
  /** "boxes": the ballot boxes' own beacon. "drand": a public drand network. */
  kind: 'boxes' | 'drand';
  chain: BeaconChain;
  round: number;
  /** boxes: one entry per box, each with its share. drand: HTTP endpoints of the network. */
  sources: { url: string; share?: BoxShare }[];
}

const isHex = (v: unknown, bytes: number): v is string => typeof v === 'string' && new RegExp(`^[0-9a-f]{${bytes * 2}}$`).test(v);

export function parseTimelock(json: string): Timelock {
  const fail = (cause?: unknown) => new BallotError('malformed', 'the poll has no readable timelock', { cause });
  let t: Timelock;
  try {
    t = JSON.parse(json) as Timelock;
  } catch (err) {
    throw fail(err);
  }
  if (typeof t !== 'object' || t === null) throw fail();
  const c = t.chain;
  const chainOk =
    typeof c === 'object' && c !== null &&
    isHex(c.hash, 32) && isHex(c.public_key, 96) && typeof c.schemeID === 'string' &&
    Number.isSafeInteger(c.genesis_time) && c.genesis_time >= 0 && Number.isSafeInteger(c.period) && c.period >= 1;
  const sourcesOk =
    Array.isArray(t.sources) && t.sources.length > 0 && t.sources.length <= 64 &&
    t.sources.every((s) => {
      if (typeof s !== 'object' || s === null || typeof s.url !== 'string' || !/^https?:\/\//.test(s.url)) return false;
      if (t.kind === 'drand') return s.share === undefined;
      return typeof s.share === 'object' && s.share !== null && isHex(s.share.public_key, 96) && isHex(s.share.possession, 48);
    });
  if (!(t.kind === 'boxes' || t.kind === 'drand') || !Number.isSafeInteger(t.round) || t.round < 1 || !chainOk || !sourcesOk) throw fail();
  return t;
}

/** How long before a poll's round the poll must close. Clocks differ, and a ballot takes time to reach the ledger. */
export const SEAL_MARGIN_SECONDS = 60;
/** How long after a poll's round ballots must stay openable. */
export const MIN_OPENING_SECONDS = 3600;

export interface SealRules {
  /** Hashes of the beacons this device accepts: the community's own boxes, and drand quicknet if it allows that. */
  trustedBeacons: readonly string[];
  /** Seconds; SEAL_MARGIN_SECONDS unless a test shortens it. */
  margin?: number;
  /** Seconds; MIN_OPENING_SECONDS unless a test shortens it. */
  openingWindow?: number;
}

/**
 * Refuses a poll whose timelock a voter should not seal to. The timelock is
 * written by the poll's organizer, so nothing in it is taken on trust:
 *
 * - the beacon must be one this device was told to accept, by its hash;
 * - for boxes, the key, schedule and hash must be exactly what the listed
 *   shares produce (each share proves its box holds its key on that schedule);
 *   for drand, the chain must be quicknet, value for value;
 * - the round must be due at least `margin` after the close, or someone could
 *   read ballots while late ones are still accepted;
 * - opening must stay possible for at least `openingWindow` after the round.
 */
export function assertSafeToSeal(timelock: Timelock, closesAt: number, openingEndsAt: number, rules: SealRules): void {
  const unsafe = (why: string) => new BallotError('unsafe-timelock', `this poll's timelock is not safe to vote with: ${why}`);
  const { chain } = timelock;
  let expected: BeaconChain;
  try {
    expected = timelock.kind === 'drand' ? DRAND_QUICKNET : beaconOf(timelock.sources.map((s) => s.share!), chain);
  } catch (err) {
    throw new BallotError('unsafe-timelock', 'this poll\'s timelock is not safe to vote with: its boxes do not vouch for this beacon', { cause: err });
  }
  const same = (Object.keys(expected) as (keyof BeaconChain)[]).every((k) => expected[k] === chain[k]);
  if (!same) throw unsafe('its beacon is not the one its sources make');
  if (!rules.trustedBeacons.includes(chain.hash)) throw unsafe('its beacon is not one this device trusts');
  const due = roundTime(chain, timelock.round);
  if (due < closesAt + (rules.margin ?? SEAL_MARGIN_SECONDS)) throw unsafe('ballots could be read too soon after the close');
  if (openingEndsAt - due < (rules.openingWindow ?? MIN_OPENING_SECONDS)) throw unsafe('there is too little time to open the ballots');
}

const info = (chain: BeaconChain) => ({ ...chain, groupHash: chain.hash, metadata: { beaconID: 'gloki-ballot' } });

function clientFor(chain: BeaconChain, beacon?: { round: number; signature: string }): ChainClient {
  const get = async (round: number) => {
    if (!beacon || beacon.round !== round) throw new BallotError('too-early', `no signature for round ${round}`);
    return { round, signature: beacon.signature, randomness: bytesToHex(sha256(hexToBytes(beacon.signature))) };
  };
  return {
    options: { disableBeaconVerification: false, noCache: true },
    chain: () => ({ baseUrl: '', info: async () => info(chain) }),
    get,
    latest: async () => get(beacon?.round ?? 0),
  };
}

/** Seals bytes to the poll's round. The result is an armored age file, as bytes. */
export async function seal(payload: Uint8Array, timelock: Timelock): Promise<Uint8Array> {
  const armored = await timelockEncrypt(timelock.round, payload as Parameters<typeof timelockEncrypt>[1], clientFor(timelock.chain));
  return utf8(armored);
}

/** The round and beacon a sealed text says it is locked to, without decrypting it. */
export function sealedTo(sealed: Uint8Array): { round: number; hash: string } | null {
  try {
    const body = fromUtf8(sealed).replace(/-----(BEGIN|END) AGE ENCRYPTED FILE-----/g, '').replace(/\s+/g, '');
    const head = atob(body).match(/^age-encryption\.org\/v1\n-> tlock (\d+) ([0-9a-f]+)\n/);
    return head ? { round: Number(head[1]), hash: head[2] } : null;
  } catch {
    return null;
  }
}

/**
 * Opens a sealed text with the round's signature. Returns null for a text that
 * is not sealed to this poll's round and beacon, or does not decrypt: such a
 * ballot can't be opened by anyone but its voter.
 */
export async function unseal(sealed: Uint8Array, timelock: Timelock, signature: string): Promise<Uint8Array | null> {
  if (!checkRoundSignature(timelock.chain, timelock.round, signature)) {
    throw new BallotError('bad-beacon', 'this is not the signature of the poll\'s round');
  }
  const to = sealedTo(sealed);
  if (!to || to.round !== timelock.round || to.hash !== timelock.chain.hash) return null;
  // tlock-js prints every beacon it uses; keep an opener's log readable.
  const log = console.log;
  console.log = () => {};
  try {
    return new Uint8Array(await timelockDecrypt(fromUtf8(sealed), clientFor(timelock.chain, { round: timelock.round, signature })));
  } catch {
    return null;
  } finally {
    console.log = log;
  }
}
