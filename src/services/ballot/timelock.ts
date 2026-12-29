// Sealing a ballot's choices to a future round of a drand chain with drand's
// tlock (identity-based encryption to the round number; tlock-js, unchanged).
// Nobody can read a sealed ballot before the chain signs that round, and
// anyone can once it has: with the standard tlock tools too, not only this code.
import { timelockDecrypt, timelockEncrypt, type ChainClient } from 'tlock-js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { checkRoundSignature, isConsistentChain, roundTime, type BeaconChain } from './beacon.ts';
import { fromUtf8, utf8 } from './encoding.ts';
import { BallotError } from './errors.ts';

/** Where a poll's ballots are sealed to, and how they travel. Stored in the poll as JSON. */
export interface Timelock {
  /** The drand chain: the ballot boxes' own network, or a public one. */
  chain: BeaconChain;
  round: number;
  /** Where the round's signature can be fetched: base URLs that answer drand's `/<hash>/public/<round>`. */
  sources: string[];
  /** The ballot boxes that hand ballots in: base URLs. */
  boxes: string[];
}

const isHex = (v: unknown, bytes: number): v is string => typeof v === 'string' && new RegExp(`^[0-9a-f]{${bytes * 2}}$`).test(v);
const isUrlList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length > 0 && v.length <= 16 && v.every((u) => typeof u === 'string' && u.length <= 256 && /^https?:\/\/[^\s]+$/.test(u));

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
    isHex(c.hash, 32) && isHex(c.public_key, 96) && isHex(c.group_hash, 32) &&
    typeof c.schemeID === 'string' && typeof c.beacon_id === 'string' &&
    Number.isSafeInteger(c.genesis_time) && c.genesis_time >= 0 && Number.isSafeInteger(c.period) && c.period >= 1;
  if (!Number.isSafeInteger(t.round) || t.round < 1 || !chainOk || !isUrlList(t.sources) || !isUrlList(t.boxes)) throw fail();
  return { chain: { ...c }, round: t.round, sources: [...t.sources], boxes: [...t.boxes] };
}

/** How long before a poll's round the poll must close. Clocks differ, and a ballot takes time to reach the ledger. */
export const SEAL_MARGIN_SECONDS = 60;
/** How long after a poll's round ballots must stay openable. */
export const MIN_OPENING_SECONDS = 3600;
/** The latest a poll's round may come after its close: later, and the count could be put off without end. */
const MAX_SEAL_DELAY_SECONDS = 3600;

export interface SealRules {
  /** Hashes of the drand chains this device accepts: the community's own boxes, and quicknet if it allows that. */
  trustedBeacons: readonly string[];
  /** Seconds; SEAL_MARGIN_SECONDS unless a test shortens it. */
  margin?: number;
  /** Seconds; MIN_OPENING_SECONDS unless a test shortens it. */
  openingWindow?: number;
  /** Seconds; MAX_SEAL_DELAY_SECONDS unless a test changes it. */
  latest?: number;
}

/**
 * Refuses a poll whose timelock a voter should not seal to. The timelock is
 * written by the poll's organizer, so nothing in it is taken on trust:
 *
 * - the chain's hash must be the one its key, schedule, seed and id make, as
 *   drand works it out, and its scheme the one tlock needs;
 * - that hash must be one this device was told to accept;
 * - the round must be due at least `margin` after the close, or someone could
 *   read ballots while late ones are still accepted;
 * - opening must stay possible for at least `openingWindow` after the round.
 *
 * The sources and boxes are not checked: a wrong address can lose a ballot or
 * delay a count, which the voter's receipt shows, but can't open or change one.
 */
export function assertSafeToSeal(timelock: Timelock, closesAt: number, openingEndsAt: number, rules: SealRules): void {
  const unsafe = (why: string) => new BallotError('unsafe-timelock', `this poll's timelock is not safe to vote with: ${why}`);
  const { chain } = timelock;
  if (!isConsistentChain(chain)) throw unsafe('its beacon does not match its own hash');
  if (!rules.trustedBeacons.includes(chain.hash)) throw unsafe('its beacon is not one this device trusts');
  const due = roundTime(chain, timelock.round);
  if (due < closesAt + (rules.margin ?? SEAL_MARGIN_SECONDS)) throw unsafe('ballots could be read too soon after the close');
  if (due > closesAt + (rules.latest ?? MAX_SEAL_DELAY_SECONDS)) throw unsafe('ballots would stay sealed too long after the close');
  if (openingEndsAt - due < (rules.openingWindow ?? MIN_OPENING_SECONDS)) throw unsafe('there is too little time to open the ballots');
}

const info = (chain: BeaconChain) => ({
  public_key: chain.public_key,
  period: chain.period,
  genesis_time: chain.genesis_time,
  hash: chain.hash,
  groupHash: chain.group_hash,
  schemeID: chain.schemeID,
  metadata: { beaconID: chain.beacon_id },
});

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

// tlock-js prints every beacon it uses; an opener's log is kept readable. Several texts may be opening at once:
// the page's own console.log is put aside by the first and put back by the last.
let quietly = 0;
let ownLog = console.log;
const silent = () => {};

async function withoutLog<T>(work: () => Promise<T>): Promise<T> {
  if (quietly++ === 0) {
    ownLog = console.log;
    console.log = silent;
  }
  try {
    return await work();
  } finally {
    if (--quietly === 0 && console.log === silent) console.log = ownLog;
  }
}

/**
 * What opens the texts sealed to a poll's round. The round's signature is
 * checked once, at the first text, however many follow. See `unseal`.
 */
export function unsealer(timelock: Timelock, signature: string): (sealed: Uint8Array) => Promise<Uint8Array | null> {
  let checked = false;
  return async (sealed) => {
    if (!checked && !checkRoundSignature(timelock.chain, timelock.round, signature)) {
      throw new BallotError('bad-beacon', 'this is not the signature of the poll\'s round');
    }
    checked = true;
    const to = sealedTo(sealed);
    if (!to || to.round !== timelock.round || to.hash !== timelock.chain.hash) return null;
    try {
      return await withoutLog(async () => new Uint8Array(await timelockDecrypt(fromUtf8(sealed), clientFor(timelock.chain, { round: timelock.round, signature }))));
    } catch {
      return null;
    }
  };
}

/**
 * Opens a sealed text with the round's signature. Returns null for a text that
 * is not sealed to this poll's round and beacon, or does not decrypt: such a
 * ballot can't be opened by anyone but its voter.
 */
export const unseal = (sealed: Uint8Array, timelock: Timelock, signature: string): Promise<Uint8Array | null> =>
  unsealer(timelock, signature)(sealed);
