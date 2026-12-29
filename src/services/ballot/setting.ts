// A build's ballot box setting (VITE_BALLOT_NETWORK): the boxes' drand chain
// and the boxes themselves, as JSON. Read when the app is built
// (vite.config.ts) and again when it runs (services/contracts/secretBallot.ts),
// so a setting that must not be used stops the build and, whatever was built, the vote.
// It is handed the ballot library's own checks (`Checks`): the app loads those only when a vote needs them.
import type { beaconChainOf, BeaconChain } from './beacon.ts';
import type { isHandinKey, trimBoxUrl } from './handin.ts';

export interface Checks {
  beaconChainOf: typeof beaconChainOf;
  isHandinKey: typeof isHandinKey;
  trimBoxUrl: typeof trimBoxUrl;
}

/** The boxes' drand chain and the boxes' addresses. */
export interface BallotNetwork {
  chain: BeaconChain;
  /** Where a round's signature can be fetched (drand's HTTP form). The boxes, unless the setting names others. */
  sources: string[];
  /** The boxes that hand ballots in. */
  boxes: string[];
  /** Each box's public hand-in key, by its address: a ballot is sealed to one box and sent through another. */
  keys: Record<string, string>;
}

const isUrl = (u: unknown): u is string => typeof u === 'string' && /^https?:\/\/[^\s]+$/.test(u);
const urlList = (v: unknown): string[] | null => (Array.isArray(v) && v.length > 0 && v.every(isUrl) ? (v as string[]) : null);
/** Boxes are named by address, or as {url, key} with the box's public hand-in key. */
function boxList(v: unknown): { url: string; key?: string }[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const out = v.map((b: unknown) => (isUrl(b) ? { url: b } : b && typeof b === 'object' && isUrl((b as { url?: unknown }).url) ? (b as { url: string; key?: string }) : null));
  return out.every((b) => b !== null) ? out : null;
}

/** One name per address, however it is written: case, a default port and closing slashes do not make another box. */
function place(url: string): string {
  const { origin, pathname, search } = new URL(url);
  return origin + pathname.replace(/\/+$/, '') + search;
}

/**
 * The setting, checked: the chain's hash is worked out here, never taken from
 * the setting, and one that is given must fit. Refuses a box named twice: it
 * would pass for the pair a sealed ballot needs, and the box a ballot goes
 * through would be the one that opens it.
 */
export function readNetworkSetting(text: string, { beaconChainOf, isHandinKey, trimBoxUrl }: Checks): BallotNetwork {
  const fail = (why: string) => new Error(`VITE_BALLOT_NETWORK: ${why}`);
  const raw = JSON.parse(text) as { chain?: Record<string, unknown>; sources?: unknown; boxes?: unknown };
  const named = boxList(raw.boxes);
  if (!raw.chain || !named) throw new Error('VITE_BALLOT_NETWORK needs a chain and at least one box');
  const boxes = named.map((b) => trimBoxUrl(b.url));
  if (new Set(boxes.map(place)).size !== boxes.length) throw fail('a ballot box is named twice');
  const keys: Record<string, string> = {};
  for (const b of named) {
    if (b.key === undefined) continue;
    // A key that is there and wrong is a mistake in the build, not a box without one.
    if (!isHandinKey(b.key)) throw fail(`the hand-in key of ${b.url} is not a key`);
    keys[trimBoxUrl(b.url)] = b.key;
  }
  const c = raw.chain;
  const chain = beaconChainOf({
    public_key: String(c.public_key ?? ''),
    period: Number(c.period),
    genesis_time: Number(c.genesis_time),
    group_hash: String(c.group_hash ?? c.groupHash ?? ''),
    beacon_id: String(c.beacon_id ?? ''),
    ...(c.schemeID === undefined ? {} : { schemeID: String(c.schemeID) }),
  });
  if (c.hash !== undefined && String(c.hash).toLowerCase() !== chain.hash) throw fail('the chain\'s hash does not fit its key, times, seed and id');
  return { chain, boxes, keys, sources: urlList(raw.sources) ?? boxes };
}

/** The same box under two addresses shows by its hand-in key. Asked when the app is built, which is where the setting comes from. */
export function assertOwnKeys({ keys }: BallotNetwork): void {
  const all = Object.values(keys);
  if (new Set(all).size !== all.length) throw new Error('VITE_BALLOT_NETWORK: two addresses have the same hand-in key, so they are one ballot box named twice');
}
