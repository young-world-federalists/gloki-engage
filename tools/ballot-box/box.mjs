// A ballot box. Not audited.
//
// A small program a steward runs next to an ordinary ibc node and a drand
// daemon. It does three jobs:
//
//   1. It hands ballots in. A voter's device sends a ballot code here (or the
//      voter pastes it into this box's page); the box submits it to the ballot
//      contract in the box's own name. The contract checks the ballot's proof,
//      not the sender, so the ledger shows the box, never the voter.
//   2. It passes on the rounds of the boxes' drand network. The drand daemon
//      next to it holds this box's share of the network's key and signs a
//      round with the other boxes only when that round's time has come. The
//      box serves finished rounds in drand's own HTTP form, after checking each.
//   3. It counts. Once a poll's round is out, the box decrypts the ballots and
//      hands the openings to the contract, which checks every one. Anyone else
//      can do the same; the box only makes sure someone does.
//
// The box can't read a ballot before the close (no box can alone), can't
// change one (the proof covers the sealed text) and can't vote. It can refuse
// to pass one on, which is why a device sends to more than one box. It keeps
// no log of requests.
//
// A ballot comes sealed to one box and through another (src/services/ballot/
// handin.ts). The box it comes through, the carrier, sees the sender's network
// address and cannot read the ballot; it holds it until the next collection
// and passes it on with the others, shuffled. The box it is sealed to, the
// opener, reads it and sees only the carrier; it hands ballots in together, a
// few at a time. So no box alone can tie a ballot to an address, and a
// ballot's time on the ledger does not show when its voter was online.
//
//   node tools/ballot-box/box.mjs init   <dir> <node url> <drand url> [chain hash]
//   node tools/ballot-box/box.mjs allow  <dir> <organizer agent> <organizer's node url>
//   node tools/ballot-box/box.mjs peer   <dir> <another box's url>
//   node tools/ballot-box/box.mjs join   <dir> <host node url> <host agent> <contract id>
//   node tools/ballot-box/box.mjs leave  <dir> <contract id>     (stop carrying a vote, e.g. when its organizer's node is gone)
//   node tools/ballot-box/box.mjs serve  <dir> [port]
//   node tools/ballot-box/box.mjs count  <dir> <contract id> <poll id>
//   node tools/ballot-box/box.mjs status <dir>
//   node tools/ballot-box/box.mjs check  <dir>     (before a restart: would the box start and work?)
//   node tools/ballot-box/box.mjs busy   <dir>     (is a vote it carries open or being counted?)
//
// README.md in this folder is the steward's guide.
import { realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { API_VERSION, Ibc, addressOf, p256Signer, servesClient } from '@ouripoupko/ibc';
import * as B from '../../src/services/ballot/index.ts';
import { ballotSource } from './source.mjs';

/** This box's release (tools/ballot-box/VERSION), shown in /health so keepers and the updater can compare boxes. */
export const BOX_VERSION = (await readFile(new URL('./VERSION', import.meta.url), 'utf8').catch(() => 'unknown')).trim();
/** When this program started: the updater of a partner box waits until a new version has run a while. */
const STARTED_AT = Math.floor(Date.now() / 1000);
const VERIFICATION_KEY = JSON.parse(await readFile(new URL('../../src/services/ballot/semaphore-16.json', import.meta.url), 'utf8'));
const PAGE_SIZE = 200; // ballots per read
const BATCH_SIZE = 50; // openings per write
const MAX_CONTRACTS = 200; // ballots one box agrees to serve
const MAX_POLLS = 50; // polls of one ballot the box counts
const TICK_MS = 15_000; // how often a running box looks for polls to count

const P256 = { name: 'ECDSA', namedCurve: 'P-256' };
const MAX_BODY = 16 * 1024;
const LEDGER_PAGE = 100; // ballots the box reads from the ledger in one request
const MAX_BATCH = 25; // sealed ballots one box passes to another in one request
const MAX_BATCH_BODY = 1024 * 1024; // room for MAX_BATCH sealed ballots of the largest size (B.MAX_SEALED_LENGTH), twice over
const MAX_HELD = 2000; // sealed ballots a box holds for other boxes, over all polls
const MAX_TICKETS = 20000; // tickets a box remembers until their polls close, over all polls
const MAX_HELD_PER_POLL = 500; // and for one poll, so that one poll cannot fill the box
const PASS_TIMEOUT_MS = 120_000; // the other box checks every proof in a request before it answers
const PEER_CHECK_MS = 5 * 60_000; // how often a box looks at its partner
const PEER_GRACE_S = 15 * 60; // how long a partner may lack an open vote before /health says so
const NODE_CHECK_MS = 5 * 60_000; // how often a box looks at its node's API version
const START_RETRY_MS = 60_000; // how long a box that could not start says why before it tries again
const JOIN_MS = 120_000; // how long a join may take
const READ_MS = 60_000; // how long the box waits for its node to answer a read (the node gives a silent host 30 s)
const HEALTH_MS = 10_000; // and to say, for /health, that it is there (the watcher waits 20 s for all of /health)
const WRITE_MS = 90_000; // and for the outcome of a write
const OVER_LOOK_MS = 5 * 60_000; // how often a box looks at a vote that is over, in case another poll was opened on it
const PASS_SKEW_S = 120; // how far apart two boxes' clocks may be for one to know the other's requests
const now = () => Date.now() / 1000;
const sameAgent = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

// ─── The box's files ─────────────────────────────────────────────────────────
// box.json: settings, nothing secret. agent.key: the P-256 key of the box's
// agent on its node, readable by the owner only and never printed. The box
// holds no beacon key: the drand daemon keeps its own share in its own folder.

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

/**
 * Changes box.json: reads it again, lets `change` alter what it says now, and
 * puts it back in one step. The keeper's commands and the running box both
 * write this file, so a lock file keeps one from undoing the other's change.
 * A lock left by a program that was stopped does not hold anyone up for long.
 */
async function updateSettings(dir, change) {
  const path = join(dir, 'box.json');
  const lock = `${path}.lock`;
  let locked = false;
  for (let i = 0; i < 100 && !locked; i++) {
    try {
      await writeFile(lock, '', { flag: 'wx' });
      locked = true;
    } catch (err) {
      if (err.code !== 'EEXIST') break;
      const made = await stat(lock).catch(() => null);
      if (made && Date.now() - made.mtimeMs > 10_000) await rm(lock, { force: true });
      else await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  try {
    const settings = await readJson(path);
    change(settings);
    const part = `${path}.${process.pid}.new`;
    await writeFile(part, JSON.stringify(settings, null, 2) + '\n', { flush: true });
    await rename(part, path);
    return settings;
  } finally {
    if (locked) await rm(lock, { force: true });
  }
}

async function loadAgentKey(dir) {
  const jwk = await readJson(join(dir, 'agent.key'));
  const privateKey = await crypto.subtle.importKey('jwk', jwk, P256, false, ['sign']);
  const b64 = (s) => Buffer.from(s, 'base64url');
  return { privateKey, publicKey: new Uint8Array([4, ...b64(jwk.x), ...b64(jwk.y)]) };
}

/** box.json as the box uses it. One without its lists (a slip in an editor) is refused in words, not met half-way through a round. */
async function readSettings(dir) {
  const settings = await readJson(join(dir, 'box.json'));
  for (const list of ['organizers', 'contracts']) if (!Array.isArray(settings?.[list])) throw new Error(`box.json has no list "${list}"`);
  if (!Array.isArray(settings.peers ?? [])) throw new Error('"peers" in box.json is not a list');
  return settings;
}

async function connect(dir) {
  const settings = await readSettings(dir).catch(atStage('settings'));
  const key = await loadAgentKey(dir).catch(atStage('settings'));
  const ibc = await Ibc.connect(settings.node, { agent: addressOf(key.publicKey), root: p256Signer(key) }).catch(atStage('node'));
  return { settings, ibc };
}

const trimSlash = (url) => String(url).replace(/\/+$/, '');
/** A node's address in one spelling, so the same node written two ways compares equal. "" for what is not an address. */
const nodeAddress = (url) => {
  try {
    const u = new URL(String(url));
    return /^https?:$/.test(u.protocol) ? u.origin + u.pathname.replace(/\/+$/, '') : '';
  } catch {
    return '';
  }
};
const withTimeout = (promise, ms, what) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`${what} did not answer in time`)), ms).unref())]);

// ─── The box's ibc client and its node ───────────────────────────────────────
// The client checks the node's API version only when it connects. A node
// upgraded under a running box leaves the box working until its next restart,
// which an automatic system update can bring at any hour (box1, 25 December
// 2026: down for 31 hours). So a running box looks at its node's version
// itself and says in /health what it found, before a restart stops it.

/** What a node says of itself (node_info): what anyone may ask. */
export async function nodeInfo(url, fetcher = fetch) {
  const res = await fetcher(`${trimSlash(url)}/ibc/app?action=node_info`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`the node answered ${res.status}`);
  return res.json();
}

/**
 * Whether this box's ibc client fits the node, from the node's node_info:
 * 'ok'; 'behind: …' (the node still serves it, a later node upgrade may not);
 * or 'refused: …' (the box cannot start against this node). In words a
 * keeper can act on; `client` (API_VERSION) is the box's own, for tests.
 */
export function clientFits(info, client = API_VERSION) {
  const api = info?.apiVersion;
  if (!Number.isInteger(api)) return 'unknown: the node did not say its API version';
  const min = Number.isInteger(info.minApiVersion) ? info.minApiVersion : api;
  const speaks = min === api ? `API ${api}` : `API ${min} to ${api}`;
  const fits = client === API_VERSION ? servesClient(api, info.minApiVersion) : min <= client && client <= api;
  if (!fits && client > api) return `refused: the node speaks ${speaks}, older than this box's ibc client (API ${client}). Upgrade the node, or put the box back on its previous version`;
  if (!fits) return `refused: the node speaks ${speaks}; this box's ibc client speaks API ${client}. Update the box (tools/ballot-box/release/README.md)`;
  if (api > client) return `behind: the node speaks ${speaks}; this box's ibc client speaks API ${client}. It still works, but a later node upgrade will stop it: update the box when no vote is open`;
  return 'ok';
}

/** Why a box could not start, in words anyone may read: no path, key or setting. */
export function startFailure(err) {
  const message = String(err?.message ?? err);
  const version = message.match(/speaks (API versions? [0-9]+(?: to [0-9]+)?); this client speaks ([0-9]+)/);
  if (version) return `its node refuses its ibc client: the node speaks ${version[1]}; the box's client speaks API ${version[2]}. Update the box (tools/ballot-box/release/README.md)`;
  if (err?.stage === 'settings') return 'it cannot read its own settings or keys; its log says which';
  if (err?.stage === 'node') return 'its ibc node does not answer it';
  if (err?.stage === 'drand') return 'its drand daemon does not answer, or serves another chain than box.json names';
  return 'it failed while starting; its log says why';
}

const atStage = (stage) => (err) => {
  throw Object.assign(err instanceof Error ? err : new Error(String(err)), { stage: err?.stage ?? stage });
};

// ─── The drand daemon next to the box ────────────────────────────────────────

async function drandJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw Object.assign(new Error(`the drand daemon answered ${res.status}`), { status: res.status });
  return res.json();
}

/** The chain the daemon serves, checked: its hash is the one its values make, and its scheme the one tlock needs. */
export async function drandChain(drandUrl, hash) {
  const base = trimSlash(drandUrl);
  if (!hash) {
    const chains = await drandJson(`${base}/chains`);
    if (!Array.isArray(chains) || chains.length !== 1) throw new Error(`the drand daemon serves ${Array.isArray(chains) ? chains.length : 'no'} chains: name the one to use by its hash`);
    [hash] = chains;
  }
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('a chain hash is 64 hex characters');
  const info = await drandJson(`${base}/${hash}/info`);
  const chain = B.beaconChainOf({
    public_key: info.public_key,
    period: info.period,
    genesis_time: info.genesis_time,
    group_hash: info.groupHash,
    beacon_id: info.metadata?.beaconID ?? '',
    schemeID: info.schemeID,
  });
  if (chain.hash !== hash) throw new Error('the drand daemon describes another chain than the one asked for');
  return chain;
}

// ─── Setting up ──────────────────────────────────────────────────────────────

export async function init(dir, node, drandUrl, hash) {
  if (!drandUrl) throw new Error('a box needs the address of its drand daemon');
  const chain = await drandChain(drandUrl, hash);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const pair = await crypto.subtle.generateKey(P256, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  await writeFile(join(dir, 'agent.key'), JSON.stringify(jwk) + '\n', { flag: 'wx', mode: 0o600 });
  await loadHandinKey(dir);
  const settings = { node: trimSlash(node), drand: { url: trimSlash(drandUrl), hash: chain.hash }, organizers: [], contracts: [], peers: [] };
  await writeFile(join(dir, 'box.json'), JSON.stringify(settings, null, 2) + '\n', { flag: 'wx' });
  const { ibc } = await connect(dir);
  try {
    if (!(await ibc.exists())) await ibc.register();
    return { agent: ibc.agent, chain };
  } finally {
    ibc.close();
  }
}

/** The box's hand-in key: ballots sealed to this box open with it. Made on first use, readable by the box's user only. */
async function loadHandinKey(dir) {
  const path = join(dir, 'handin.key');
  try {
    return (await readFile(path, 'utf8')).trim();
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const { secretKey } = B.newHandinKey();
  await writeFile(path, secretKey + '\n', { flag: 'wx', mode: 0o600 });
  return secretKey;
}

/** Names another box this one passes sealed ballots on to. */
export async function peer(dir, url) {
  if (!isNodeUrl(url)) throw new Error('name the other box by its address: peer <dir> <box url>');
  await updateSettings(dir, (settings) => {
    settings.peers = [...new Set([...(settings.peers ?? []), trimSlash(url)])];
  });
}

async function readJsonOr(path, otherwise) {
  try {
    return await readJson(path);
  } catch (err) {
    if (err.code === 'ENOENT') return otherwise;
    throw err;
  }
}

/** Replaces a file in one step, so a box stopped half-way keeps the old one whole. */
async function writeJson(path, value) {
  await writeFile(`${path}.new`, JSON.stringify(value) + '\n', { mode: 0o600, flush: true });
  await rename(`${path}.new`, path);
}

/**
 * Saves a file whose content is `value()`. One write at a time: two at once
 * would share one `.new` file and could leave a broken one behind. Each writes
 * what holds when it starts, so calls that come while one waits share it.
 */
function saver(path, value) {
  let last = Promise.resolve();
  let next = null;
  return () => {
    next ??= last.then(() => {
      next = null;
      return writeJson(path, value());
    });
    last = next.catch(() => {});
    return next;
  };
}

/**
 * Reads one of the files a running box keeps. One it cannot make sense of is
 * put aside under another name, for the keeper to look at, and the box starts
 * without it: a box that stays off serves no vote at all.
 */
async function loadState(dir, name, otherwise, fits) {
  const path = join(dir, name);
  let text;
  try {
    text = await readFile(path, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return otherwise;
    throw err;
  }
  try {
    const value = JSON.parse(text);
    if (fits(value)) return value;
  } catch {
    // Not JSON: put aside like any other text the box cannot use.
  }
  const aside = `${path}.unreadable-${Date.now()}`;
  await rename(path, aside);
  console.error(`${name} could not be read: it is kept as ${aside}, and the box starts without it`);
  return otherwise;
}

/** The files put aside (loadState) that are still in the box's folder, by the names they had. */
async function filesSetAside(dir) {
  const names = (await readdir(dir).catch(() => [])).map((name) => name.match(/^(.+)\.unreadable-\d+$/)?.[1]).filter(Boolean);
  return [...new Set(names)].sort();
}

const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isPool = (v) => isRecord(v) && Array.isArray(v.ballots) && isRecord(v.considered)
  && v.ballots.every((b) => typeof b?.key === 'string' && typeof b.nullifier === 'string' && typeof b.code === 'string');
const isHeld = (v) => Array.isArray(v) && v.every((h) => typeof h?.to === 'string' && typeof h.contract === 'string' && typeof h.sealed === 'string' && Number.isFinite(h.closes_at));
const isTickets = (v) => isRecord(v) && Object.values(v).every((t) => Array.isArray(t) && Number.isFinite(t[1]));
// carried.json: how many voters gave this box a sealed ballot to carry, per poll ("contract/poll" -> [voters, closes_at]),
// kept for CARRIED_KEPT_S after the close. After the close anyone may ask it (/carried): with the ballots on the ledger it
// shows a result that misses ballots the boxes took (release test, 31 December 2026). It names nobody and no time.
const isCarried = (v) => isRecord(v) && Object.values(v).every((c) => Array.isArray(c) && Number.isInteger(c[0]) && Number.isFinite(c[1]));
const CARRIED_KEPT_S = 30 * 24 * 3600;

// ends.json: when each vote the box carries is over (the last opening_ends_at of its polls, and how many
// polls it had), as the running box read it: { [contract]: { until, polls } }. A vote that is over needs
// nothing more from the box, so its organizer's node may go away without the box being held up by it.
const isEnds = (v) => isRecord(v) && Object.values(v).every((e) => Number.isFinite(e?.until) && Number.isInteger(e.polls));
const isOver = (end, t) => !!end && end.polls > 0 && t >= end.until;
/** For the commands, which run beside the box: they read ends.json and leave it alone. */
const readEnds = async (dir) => {
  const ends = await readJson(join(dir, 'ends.json')).catch(() => ({}));
  return isEnds(ends) ? ends : {};
};

const isNodeUrl = (url) => typeof url === 'string' && url.length <= 256 && /^https?:\/\/[^\s]+$/.test(url);

/**
 * Lets an organizer's ballots be served on request, without the steward
 * joining each one by hand. The organizer is named with their node: the box
 * then talks to that node only, whatever a request says. "*" allows anyone on
 * any node, which is for trying a box out, not for running one.
 */
export async function allow(dir, organizer, node) {
  if (organizer !== '*') {
    if (!/^0x[0-9a-fA-F]{40}$/.test(organizer)) throw new Error('an organizer is an agent id (0x and 40 hex characters), or * for anyone');
    if (!isNodeUrl(node)) throw new Error('name the organizer\'s node too: allow <dir> <organizer agent> <node url>');
  }
  await updateSettings(dir, (settings) => {
    if (organizer === '*') {
      if (!settings.organizers.includes('*')) settings.organizers.push('*');
      return;
    }
    // An entry without a node is from before organizers were named with theirs: it no longer allows anyone, so it goes.
    settings.organizers = settings.organizers.filter((o) => o === '*' || (o?.agent && !sameAgent(o.agent, organizer)));
    settings.organizers.push({ agent: organizer, node: nodeAddress(node) });
  });
}

/** Whether the steward allowed this organizer on this node. */
const allowed = (settings, agent, node) =>
  settings.organizers.some((o) => o === '*' || (sameAgent(o?.agent, agent) && !!o.node && nodeAddress(o.node) === nodeAddress(node)));

/** Whether a node address only means "this machine" (127.0.0.1, localhost, ::1). */
const isLoopback = (url) => {
  try {
    const host = new URL(String(url)).hostname.replace(/^\[|\]$/g, '');
    return host === 'localhost' || host.endsWith('.localhost') || host === '::1' || /^127\./.test(host);
  } catch {
    return false;
  }
};

// The join tells the host which node to answer: the address this box connected with. A host on
// another machine that is told "127.0.0.1" answers itself, and the join never completes (26 Dec 2026).
const LOOPBACK_HINT = 'box.json names your node by a loopback address, so a host on another machine cannot answer it: ' +
  'set "node" to your node\'s public address (https://…), restart the box and join again';

async function joinAsGuest(ibc, hostUrl, hostAgent, contract, joinMs = JOIN_MS) {
  const loopback = isLoopback(ibc.url) && nodeAddress(hostUrl) !== nodeAddress(ibc.url);
  if (loopback) console.warn(`warning: ${LOOPBACK_HINT} (unless ${hostUrl} is this same node)`);
  const source = await ballotSource();
  let stop = () => {};
  const joined = new Promise((resolve, reject) => {
    const late = loopback ? `the join did not complete in time: ${LOOPBACK_HINT}` : 'the join did not complete in time';
    const timer = setTimeout(() => reject(new Error(late)), joinMs);
    const off = ibc.onEvent((e) => {
      // Another vote's join may end while this one is on its way (the keeper's `join` next to the running box).
      if (e.action !== 'join_contract' || (e.contract && e.contract.toLowerCase() !== contract.toLowerCase())) return;
      if (e.error) reject(new Error(e.error));
      else if (e.reply === false) reject(new Error(e.reason || 'the join was refused'));
      else resolve('joined');
    });
    stop = () => { clearTimeout(timer); off(); };
  });
  // It may fail while nobody waits for it: that must not end the box.
  joined.catch(() => {});
  try {
    // The node refuses a contract of any other source than the ballot's.
    const sent = await Promise.race([ibc.join(contract, hostUrl, hostAgent, { source, guest: true }), joined]);
    // null: the box's agent has this contract already (an earlier join the box did not write down). No event comes for it.
    if (sent !== null) await joined;
  } finally {
    stop();
  }
}

const serves = (settings, contract) => settings.contracts.some((c) => c.id === contract);

/** Writes down that this box carries a vote. Returns the settings as they are then. */
const addContract = (dir, entry) => updateSettings(dir, (settings) => {
  if (!serves(settings, entry.id)) settings.contracts.push(entry);
});

/** Joins a ballot contract as a guest of its host, so the box can hand ballots in and count. */
export async function joinContract(dir, hostUrl, hostAgent, contract) {
  const { settings, ibc } = await connect(dir);
  try {
    if (serves(settings, contract)) return;
    await joinAsGuest(ibc, hostUrl, hostAgent, contract);
    await addContract(dir, { id: contract, host: trimSlash(hostUrl), agent: hostAgent });
  } finally {
    ibc.close();
  }
}

/** Stops carrying a vote that is over, or whose organizer's node is gone for good. Never one that is known to be running. */
export async function leave(dir, contract) {
  if (!serves(await readJson(join(dir, 'box.json')), contract)) throw new Error('this box does not carry that vote');
  const end = (await readEnds(dir))[contract];
  if (end && now() < end.until) throw new Error(`that vote is open or being counted until ${new Date(end.until * 1000).toISOString()}`);
  await updateSettings(dir, (settings) => {
    settings.contracts = settings.contracts.filter((c) => c.id !== contract);
  });
}

// ─── Counting ────────────────────────────────────────────────────────────────

/**
 * Opens a closed poll's ballots: decrypts them with the round's signature
 * (already checked against the poll's chain) and hands the openings to the contract.
 */
async function countWith(ibc, contract, poll, signature) {
  const sealed = [];
  for (let first = 1; ; first += PAGE_SIZE) {
    const page = await ibc.read(contract, 'get_ballots', { poll_id: poll.id, first, limit: PAGE_SIZE });
    sealed.push(...B.castBallotsOf(page, first));
    if (page.length < PAGE_SIZE) break;
  }
  const { openings, unreadable } = await B.openBallots(poll, sealed, signature);
  for (let i = 0; i < openings.length; i += BATCH_SIZE) {
    await ibc.write(contract, 'open_ballots', B.openValues(poll.id, openings.slice(i, i + BATCH_SIZE)));
  }
  const after = await ibc.read(contract, 'get_poll', { poll_id: poll.id });
  return { opened: openings.length, unreadable, totals: after.totals, cast: after.cast, counted: after.counted, spoiled: after.spoiled };
}

/** Counts one poll by hand, with the round from the poll's own sources. */
export async function count(dir, contract, pollId, fetcher = fetch) {
  const { ibc } = await connect(dir);
  try {
    const poll = B.pollOf(Number(pollId), await ibc.read(contract, 'get_poll', { poll_id: Number(pollId) }));
    return await countWith(ibc, contract, poll, await B.fetchRoundSignature(poll.timelock, fetcher));
  } finally {
    ibc.close();
  }
}

// ─── Serving ─────────────────────────────────────────────────────────────────

const PAGE = (message = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Ballot box</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem}textarea{width:100%;height:12rem;font:13px monospace}button{font:inherit;padding:.5rem 1rem}.m{padding:.75rem;border:1px solid #888}</style>
</head><body>
<h1>Ballot box</h1>
${message ? `<p class="m" role="status">${message}</p>` : ''}
<p>Paste your ballot code below. The code does not say who you are, and this box cannot read your choices. This page uses no scripts and no cookies.</p>
<form method="post" action="./"><label for="code">Ballot code</label><br>
<textarea id="code" name="code" required autocomplete="off" spellcheck="false"></textarea><br>
<button type="submit">Put ballot in the box</button></form>
</body></html>`;

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Looks at one partner box: is it there, and does it carry every open vote
 * this box carries, read the same way? `votes` is this box's open votes as
 * { contract, poll, digest }; `missingSince` maps "contract/poll" to when the
 * partner was first seen without it (kept by the caller between looks).
 * Returns 'ok', 'down', 'missing a vote' or 'reads a vote differently'.
 * It asks the partner only what a voter's device asks it (/health, /vote),
 * on a timer, never because a ballot arrived.
 */
export async function lookAtPeer(url, votes, missingSince, { fetcher = fetch, at = now(), grace = PEER_GRACE_S } = {}) {
  const get = (path) => fetcher(`${url}${path}`, { signal: AbortSignal.timeout(20_000) });
  try {
    const res = await get('/health');
    // 503 is a box that answers and says what is wrong with it: its own /health shows that, and its keeper hears of it.
    if (res.status !== 200 && res.status !== 503) return 'down';
  } catch {
    return 'down';
  }
  let verdict = 'ok';
  const open = new Set();
  for (const { contract, poll, digest } of votes) {
    const key = `${contract}/${poll}`;
    open.add(key);
    let theirs = null;
    try {
      const res = await get(`/vote/${contract}/${poll}`);
      if (res.status === 200) theirs = String((await res.json()).digest ?? '');
    } catch {
      return 'down';
    }
    if (theirs !== null) {
      missingSince.delete(key);
      if (theirs !== digest) return 'reads a vote differently';
      continue;
    }
    // Not ready: a partner that has just been asked to carry it reads it within a tick or two.
    if (!missingSince.has(key)) missingSince.set(key, at);
    if (at - missingSince.get(key) >= grace) verdict = 'missing a vote';
  }
  for (const key of [...missingSince.keys()]) if (!open.has(key)) missingSince.delete(key);
  return verdict;
}

async function body(req, most = MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > most) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Runs a box. Returns its server and a function that stops it. */
export async function serve(dir, port = 2700, host = '127.0.0.1', { tickMs = TICK_MS, handin = {}, fetcher = fetch, joinMs = JOIN_MS, overLookMs = OVER_LOOK_MS } = {}) {
  const { settings, ibc } = await connect(dir);
  let handinKey;
  let chain;
  let pool; // checked ballots this box will hand in
  let held; // sealed ballots on their way to another box
  let tickets; // the tickets those came with
  let ends; // when each vote is over
  let carried; // how many voters gave this box a sealed ballot to carry, per poll
  try {
    handinKey = await loadHandinKey(dir).catch(atStage('settings'));
    chain = await drandChain(settings.drand.url, settings.drand.hash).catch(atStage('drand'));
    pool = await loadState(dir, 'pool.json', { ballots: [], considered: {} }, isPool).catch(atStage('settings'));
    held = await loadState(dir, 'held.json', [], isHeld).catch(atStage('settings'));
    tickets = new Map(Object.entries(await loadState(dir, 'tickets.json', {}, isTickets).catch(atStage('settings'))));
    ends = await loadState(dir, 'ends.json', {}, isEnds).catch(atStage('settings'));
    carried = new Map(Object.entries(await loadState(dir, 'carried.json', {}, isCarried).catch(atStage('settings'))));
  } catch (err) {
    ibc.close();
    throw err;
  }
  // How often this box has asked its node for something a contract holds: a check can then show that a ballot's arrival sets off no such request.
  let nodeReads = 0;
  const readNode = ibc.read.bind(ibc);
  ibc.read = (...args) => {
    nodeReads += 1;
    return withTimeout(readNode(...args), READ_MS, 'the node');
  };
  // A write waits for the node's event stream, which may never open: the box must hear of it and go on.
  const writeNode = ibc.write.bind(ibc);
  ibc.write = (...args) => withTimeout(writeNode(...args), WRITE_MS, 'the node');
  // Every box of a network keeps the same rules; box.json may set them ("handin") for a network that agreed on others.
  const rules = { ...B.HANDIN_RULES, ...(settings.handin ?? {}), ...handin };
  if (settings.organizers.some((o) => o !== '*' && !o?.node)) console.warn('box.json lists organizers without their node; they are not served until allowed again: allow <dir> <organizer agent> <node url>');
  if (settings.organizers.includes('*')) console.warn('this box serves anyone\'s ballots ("*"): for trying it out only');
  // The steward may run `allow` or `join` while the box serves: the lists are read again before each use.
  async function refresh() {
    const onDisk = await readSettings(dir);
    settings.organizers = onDisk.organizers;
    settings.contracts = onDisk.contracts;
    settings.peers = onDisk.peers ?? [];
  }
  // Budgets a minute, over all senders: the box keeps no per-sender state.
  // `batches` and `batchChecks` are for what a partner box passes on and has signed (signedByPartner):
  // kept apart, so that junk sent to this box cannot use up the room its partner's ballots need. What
  // is not signed (a partner of an earlier version, or a stranger) has the small `unsigned…` budgets.
  // `rounds` is for finished rounds that no vote here needs and that the box does not hold.
  const LIMITS = { checks: 600, writes: 120, joins: 6, lookups: 60, passes: 600, batches: 120, batchChecks: 1200, unsignedBatches: 30, unsignedChecks: 300, rounds: 60 };
  let budget = { ...LIMITS };
  const refill = setInterval(() => (budget = { ...LIMITS }), 60_000);
  refill.unref();

  // ── The beacon ──
  // A finished round never changes, so each is fetched from the daemon once.
  const rounds = new Map();
  const fetching = new Map(); // rounds being fetched: many devices ask for the same one at once
  function roundOf(n) {
    if (rounds.has(n)) return rounds.get(n);
    if (!fetching.has(n)) fetching.set(n, fetchRound(n).finally(() => fetching.delete(n)));
    return fetching.get(n);
  }
  async function fetchRound(n) {
    const { signature } = await drandJson(`${settings.drand.url}/${chain.hash}/public/${n}`);
    if (typeof signature !== 'string' || !B.checkRoundSignature(chain, n, signature)) throw new Error('the drand daemon sent a wrong signature');
    if (rounds.size >= 256) rounds.delete(rounds.keys().next().value);
    rounds.set(n, signature);
    return signature;
  }
  /** Whether a poll is sealed to this box's own chain. A running box counts no other: it fetches nothing from addresses an organizer chose. */
  const onOwnChain = (timelock) => timelock.chain.hash === chain.hash && B.isConsistentChain(timelock.chain);

  // ── What the contract holds ──
  // A poll never changes, so each is read once. So is the roll: it is closed from the moment a
  // ballot's first poll is opened.
  const polls = new Map();
  const untils = new Map(); // "contract/poll" -> opening_ends_at, also of a poll the box cannot make sense of
  const rolls = new Map(); // "contract/poll" -> root
  async function pollOf(contract, id) {
    const key = `${contract}/${id}`;
    if (!polls.has(key)) {
      const record = await ibc.read(contract, 'get_poll', { poll_id: id });
      const until = Number(record?.opening_ends_at);
      untils.set(key, Number.isFinite(until) ? until : 0);
      polls.set(key, B.pollOf(id, record));
    }
    return polls.get(key);
  }
  /**
   * A poll as the box read it on its own rounds, or null while it has not.
   * For everything that happens because a ballot arrived: the organizer's
   * node must see no request of this box's next to a voter's visit.
   */
  const knownPoll = (contract, id) => polls.get(`${contract}/${id}`) ?? null;
  // What each ballot is about, read once with its first poll: part of the vote's digest.
  const subjects = new Map(); // contract -> subject
  /**
   * The digest of a vote as this box read it (handin.ts, voteDigest), or null
   * while it has not read all of it. A device makes no ballot unless every box
   * that answers has its own digest: a node that told one voter something else
   * than the boxes could otherwise pick that voter's ballot out at a box.
   */
  function digestOf(contract, id) {
    const poll = knownPoll(contract, id);
    const root = poll && rolls.get(`${contract}/${id}`);
    const subject = subjects.get(contract);
    return poll && root !== undefined && root !== null && subject !== undefined ? B.voteDigest(contract, poll, root, subject) : null;
  }
  const NOT_READY = 'this box is not ready for that vote yet; try again in a minute';
  /**
   * The root of the roll a poll's ballots are made for, or null while the box
   * has not read it. It is read (`read`) on the box's own rounds only, and
   * right after the box starts serving a ballot: a ballot's arrival sets off
   * no request to the organizer's node.
   */
  async function votingRoll(contract, poll, read = false) {
    const key = `${contract}/${poll.id}`;
    if (rolls.has(key) || !read) return rolls.get(key) ?? null;
    const roll = await ibc.read(contract, 'get_roll');
    if (Number(roll.size) < poll.min_roll) return null;
    if (rolls.size >= 4096) rolls.delete(rolls.keys().next().value);
    rolls.set(key, BigInt(roll.root));
    return rolls.get(key);
  }
  // What the ledger holds of a poll's ballots, as the box saw it on its own rounds and from its own
  // hand-ins: nullifier -> commitment. A ballot's arrival is checked against this, not against the
  // organizer's node: a request there, next to the arrival, would tell that node when a voter was here.
  const ledgers = new Map(); // "contract/poll" -> { next, seen }
  const ledgerOf = (contract, id) => {
    const key = `${contract}/${id}`;
    if (!ledgers.has(key)) ledgers.set(key, { next: 1, seen: new Map() });
    return ledgers.get(key);
  };
  async function lookAtLedger(contract, id) {
    const ledger = ledgerOf(contract, id);
    for (;;) {
      const page = await ibc.read(contract, 'get_ballots', { poll_id: id, first: ledger.next, limit: LEDGER_PAGE });
      for (const b of page) ledger.seen.set(String(b.nullifier), b.commitment);
      ledger.next += page.length;
      if (page.length < LEDGER_PAGE) return;
    }
  }
  /** Whether this very ballot was on the ledger when the box last looked: true, false (another ballot of this voter's is), or null. */
  function seen(contract, ballot) {
    const commitment = ledgerOf(contract, ballot.poll_id).seen.get(ballot.nullifier.toString());
    return commitment === undefined ? null : commitment === B.toHex(ballot.commitment);
  }
  /** Whether this very ballot is on the ledger now (another box may have handed it in). Asked when the box hands ballots in, never when one arrives. */
  async function recorded(contract, ballot) {
    const [number, commitment] = await ibc.read(contract, 'ballot_of', { poll_id: ballot.poll_id, nullifier: ballot.nullifier.toString() });
    if (number === '0') return null;
    return commitment === B.toHex(ballot.commitment);
  }

  // ── Serving a ballot on request ──
  let joining = Promise.resolve();
  /** Starts serving a ballot whose organizer the steward allowed. Returns { status, ok, message }. */
  async function startServing(contract, server, agent) {
    const no = (status, message) => ({ status, ok: false, message });
    if (typeof contract !== 'string' || !/^0x[0-9a-f]{64}$/.test(contract)) return no(400, 'no contract');
    await refresh();
    if (serves(settings, contract)) {
      // Its organizer may have opened another poll on a vote this box takes for over: looked at on the next round.
      overLooked.delete(contract);
      return { status: 200, ok: true, message: 'already serving' };
    }
    if (!isNodeUrl(server) || typeof agent !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(agent)) return no(400, 'no host');
    if (!allowed(settings, agent, server)) return no(403, 'this box does not serve that organizer\'s ballots');
    if (settings.contracts.filter((c) => !isOver(ends[c.id], now())).length >= MAX_CONTRACTS) return no(409, 'this box serves as many ballots as it can');
    if (budget.lookups-- <= 0) return no(429, 'this box is busy; try again in a minute');
    // One join at a time: two requests for the same ballot must not both join.
    const turn = joining.then(async () => {
      await refresh();
      if (serves(settings, contract)) return { status: 200, ok: true, message: 'already serving' };
      try {
        // Before the box joins anything: the ballot, on its organizer's node, must name that organizer as its own.
        if (!sameAgent(await withTimeout(Ibc.publicRead(trimSlash(server), agent, contract, 'organizer'), 15_000, 'the organizer\'s node'), agent)) return no(403, 'that ballot belongs to another organizer');
      } catch {
        return no(502, 'this box could not read that ballot on its organizer\'s node');
      }
      // Only a real ballot of an allowed organizer uses up a join: made-up contract ids must not keep the box from new votes.
      if (budget.joins-- <= 0) return no(429, 'this box is busy; try again in a minute');
      try {
        await joinAsGuest(ibc, trimSlash(server), agent, contract, joinMs);
        // And again from the copy the box now holds, which is the one it will write to.
        if (!sameAgent(await ibc.read(contract, 'organizer'), agent)) return no(403, 'that ballot belongs to another organizer');
      } catch {
        return no(502, 'this box could not join that ballot');
      }
      settings.contracts = (await addContract(dir, { id: contract, host: trimSlash(server), agent })).contracts;
      // Its poll and roll are read now, at the organizer's request, and not when the first ballot comes.
      setTimeout(round, 0);
      return { status: 200, ok: true, message: 'serving' };
    });
    joining = turn.catch(() => {});
    return turn;
  }

  // ── Taking a ballot ──
  /** Checks one ballot code as the contract will. Returns { status, ok, message } and, when ok, the ballot. */
  async function check(code, from = 'checks') {
    const no = (status, message) => ({ status, ok: false, message });
    let decoded;
    try {
      decoded = B.decodeBallotCode(code);
    } catch (err) {
      return no(400, err.message);
    }
    const { contract, ballot } = decoded;
    await refresh();
    if (!serves(settings, contract)) return no(404, 'this box does not serve that ballot');
    // The box counts a ballot's first polls only: it takes no ballot it would not count.
    if (ballot.poll_id > MAX_POLLS) return no(404, 'this box does not know that poll');
    if (budget[from]-- <= 0) return no(429, 'this box is busy; try again in a minute, or use another box');

    // Everything the contract will check, checked here first, so junk never reaches the node.
    // The box reads a vote's poll and roll on its own rounds, never when a ballot comes: until it has, it takes none.
    const poll = knownPoll(contract, ballot.poll_id);
    if (!poll) return no(429, NOT_READY);
    if (now() >= poll.closes_at) return no(409, 'The poll is closed');
    const root = await votingRoll(contract, poll);
    if (root === null) return no(429, NOT_READY);
    // Every ballot names the same roll: it was closed when the poll was opened.
    if (root !== ballot.root) return no(400, 'Unknown roll');
    const to = B.sealedTo(ballot.sealed_choices);
    if (!to || to.round !== poll.timelock.round || to.hash !== poll.timelock.chain.hash) return no(400, 'this ballot is not sealed to the poll\'s round');
    const message = B.ballotMessage(ballot.commitment, ballot.sealed_choices);
    if (!(await B.verifyMembership(VERIFICATION_KEY, { root: ballot.root, nullifier: ballot.nullifier, points: ballot.points, message, scope: poll.scope }))) return no(400, 'Invalid proof');
    const before = seen(contract, ballot);
    if (before === true) return { status: 200, ok: true, message: 'already recorded' };
    if (before === false) return no(409, 'This voter has already voted');
    return { status: 200, ok: true, message: '', contract, ballot, poll };
  }

  // ── The opener's side: ballots this box will hand in ──
  // Checked ballots wait here until the box hands them in together
  // (openerTurn). Kept on disk, so a restart loses none.
  // `considered`: when the box last looked at a poll (openerTurn); `closes`: when it closes.
  const savePool = saver(join(dir, 'pool.json'), () => pool);
  const pollKey = (contract, id) => `${contract}/${id}`;

  /**
   * Takes one ballot code: checks it and keeps it for the next time this box
   * hands ballots in. Returns { status, ok, message, by }: "held" with the
   * latest time it will be on the ledger, or "recorded" when it went in at once.
   */
  async function handIn(code, { turnNow = true, from = 'checks' } = {}) {
    // The same ballot again (both ways round, or sent twice): no second look at its proof.
    const same = pool.ballots.find((b) => b.code === code);
    const checked = same ? null : await check(code, from);
    if (checked && !checked.ballot) return checked;
    const { contract, ballot } = checked ?? B.decodeBallotCode(code);
    const poll = checked?.poll ?? knownPoll(contract, ballot.poll_id);
    if (!poll) return { status: 429, ok: false, message: NOT_READY };
    if (now() >= poll.closes_at) return { status: 409, ok: false, message: 'The poll is closed' };
    const key = pollKey(contract, ballot.poll_id);
    const nullifier = ballot.nullifier.toString();
    const held = same ?? pool.ballots.find((b) => b.key === key && b.nullifier === nullifier);
    if (held && held.code !== code) return { status: 409, ok: false, message: 'This voter has already voted' };
    if (!held) {
      pool.ballots.push({ key, nullifier, code });
      (pool.closes ??= {})[key] = poll.closes_at;
      await savePool();
    }
    // Before the last collection a ballot waits for the box's own tick: handing in now, or asking the
    // node whether it is in, would put a request next to its voter's visit.
    if (turnNow && now() >= B.lastCollection(poll.closes_at, rules) + rules.grace) {
      // A turn that fails leaves the ballot here, saved: the box tries again on its own rounds.
      await turn(contract, ballot.poll_id).catch(() => {});
    }
    if (!pool.ballots.some((b) => b.key === key && b.nullifier === nullifier)) {
      const there = seen(contract, ballot) ?? await recorded(contract, ballot);
      return there === true ? { status: 200, ok: true, message: 'recorded' } : { status: 409, ok: false, message: 'The ledger did not take this ballot' };
    }
    return { status: 200, ok: true, message: 'held', by: Math.ceil(B.onLedgerBy(poll.closes_at, now(), rules)) };
  }

  // What went wrong when ballots were last to be put on the ledger, by poll. In /health as `ledger`, so a
  // keeper hears of it while there is still time.
  const handinFailures = new Map(); // "contract/poll" -> why
  let dropped = 0; // ballots this box let go of without having seen them on the ledger, since it started
  /** Says how many ballots were let go: a number, and nothing about whose, which or when they came. */
  function letGo(n, why) {
    if (n === 0) return;
    dropped += n;
    console.error(`${n} ballot${n === 1 ? '' : 's'} let go: ${why}`);
  }
  const forget = (key) => {
    pool.ballots = pool.ballots.filter((b) => b.key !== key);
    delete pool.considered[key];
    if (pool.closes) delete pool.closes[key];
    handinFailures.delete(key);
  };

  /** The node that holds a vote. Work for one host waits for that host only: one that hangs must not hold up the others' votes. */
  const hostOf = (contract) => nodeAddress(settings.contracts.find((c) => c.id === contract)?.host) || contract;

  /** Hands in what this box holds for one poll, if it is time (openerTurn). One poll of a host at a time. */
  const turning = new Map(); // host -> the last turn asked for
  function turn(contract, id) {
    const key = pollKey(contract, id);
    const host = hostOf(contract);
    const run = (turning.get(host) ?? Promise.resolve()).then(() => handInDue(contract, id, key)).then(
      (failure) => { if (failure) handinFailures.set(key, failure); else handinFailures.delete(key); },
      (err) => { handinFailures.set(key, String(err?.message ?? err)); throw err; },
    );
    const settled = run.catch(() => {}).then(() => { if (turning.get(host) === settled) turning.delete(host); });
    turning.set(host, settled);
    return run;
  }
  /** One turn. Returns why ballots that were due are still here, or ''. */
  async function handInDue(contract, id, key) {
    const mine = () => pool.ballots.filter((b) => b.key === key);
    if (mine().length === 0) return '';
    if (!pool.closes?.[key] && !serves(settings, contract)) {
      // The keeper had the box leave this vote, and nothing says when it closes (a file of an earlier version).
      const n = mine().length;
      forget(key);
      await savePool();
      letGo(n, 'the box no longer carries their vote');
      return '';
    }
    const closesAt = pool.closes?.[key] ?? (isOver(ends[contract], now()) ? 0 : (await pollOf(contract, id)).closes_at);
    const t = now();
    if (t >= closesAt) {
      // Too late for the ledger: nothing more can be done with them. Another box may have handed them in.
      const late = mine();
      forget(key);
      await savePool();
      let missing = 0;
      let answers = true;
      for (const b of late) {
        let there = null;
        try {
          if (answers) there = await recorded(contract, B.decodeBallotCode(b.code).ballot);
        } catch {
          answers = false;
        }
        if (there === null) missing += 1;
      }
      letGo(missing, 'their vote closed before this box saw them on the ledger');
      return '';
    }
    const due = B.openerTurn(closesAt, t, pool.considered[key] ?? 0, rules);
    // A group that was begun and cut short (its node stopped answering) is finished at once, whatever is
    // left of it: until then what did go in stands alone on the ledger.
    const begun = mine().some((b) => b.begun);
    if (due === 'wait' && !begun) return '';
    // Too few to hand in: noted as looked at, and nothing is asked of the node.
    if (due === 'enough' && !begun && mine().length < rules.least) {
      pool.considered[key] = t;
      await savePool();
      return '';
    }
    // Another box may have handed some in already.
    const waiting = [];
    for (const b of due === 'wait' ? mine().filter((x) => x.begun) : mine()) {
      const { ballot } = B.decodeBallotCode(b.code);
      const there = await recorded(contract, ballot);
      if (there === null) {
        waiting.push(b);
        continue;
      }
      // Remembered, so the same ballot arriving again is answered without asking the node.
      ledgerOf(contract, id).seen.set(b.nullifier, there ? B.toHex(ballot.commitment) : 'another ballot');
      pool.ballots = pool.ballots.filter((x) => x !== b);
    }
    const group = due === 'all' || waiting.length >= rules.least ? waiting : waiting.filter((b) => b.begun);
    // A group goes in whole or not now: with too little of this minute's writes left, it waits for the next tick.
    // Nothing is tried then, so what was wrong at the last try still holds.
    if (due !== 'all' && budget.writes < Math.min(group.length, LIMITS.writes)) {
      await savePool();
      return handinFailures.get(key) ?? '';
    }
    if (due !== 'wait') pool.considered[key] = t;
    // Taken from the budget at once: another host's votes are handed in at the same time.
    const goes = Math.min(group.length, Math.max(0, budget.writes));
    budget.writes -= goes;
    if (due !== 'all') for (const b of group) b.begun = true;
    await savePool();
    let failure = '';
    let refused = 0;
    // In an order of the box's own making: the order they came in must not show.
    for (const b of B.shuffled(group).slice(0, goes)) {
      const { ballot } = B.decodeBallotCode(b.code);
      const began = Date.now();
      try {
        await ibc.write(contract, 'cast', B.castValues(ballot));
        ledgerOf(contract, id).seen.set(ballot.nullifier.toString(), B.toHex(ballot.commitment));
      } catch (err) {
        // Taken by the ledger from another box in the meantime, or refused for good: either way it leaves the pool.
        const why = String(err?.message ?? err);
        let there;
        try {
          there = await recorded(contract, ballot);
        } catch {
          // The node does not answer at all: the rest would fare no better. They stay for the next tick.
          failure ||= why;
          break;
        }
        if (there === null && !/execution reverted/.test(why)) {
          failure ||= why;
          // One that ran out of time: so would the others, and this host's other votes wait behind them.
          if (Date.now() - began > 30_000) break;
          continue;
        }
        if (there === null) refused += 1;
      }
      pool.ballots = pool.ballots.filter((x) => x !== b);
    }
    await savePool();
    letGo(refused, 'the ballot contract refused them');
    return goes === 0 && group.length > 0 ? handinFailures.get(key) ?? '' : failure;
  }

  // ── The carrier's side: sealed ballots on their way to another box ──
  // `held` (held.json) is what waits to go. `tickets` (tickets.json) is every ticket this box took, until its
  // poll closes: `${contract} ${poll} ${nullifier}` -> [envelope hash, closes_at].
  // Kept after the ballot has gone on, so a ballot the other box received from this one cannot be sent back
  // to be carried again in a later group. Written with sorted keys: the file says nothing of arrival order.
  const writeHeld = saver(join(dir, 'held.json'), () => held);
  const writeTickets = saver(join(dir, 'tickets.json'), () => Object.fromEntries([...tickets].sort(([a], [b]) => (a < b ? -1 : 1))));
  const writeCarried = saver(join(dir, 'carried.json'), () => Object.fromEntries([...carried].sort(([a], [b]) => (a < b ? -1 : 1))));
  // Many ballots at once share one write of the files: a sender is answered once its ballot is on disk.
  let saving = null;
  const saveHeld = () => (saving ??= new Promise((resolve) => setTimeout(resolve, 200)).then(async () => {
    saving = null;
    const t = now();
    for (const [k, [, closes]] of tickets) if (t >= closes) tickets.delete(k);
    for (const [k, [, closes]] of carried) if (t >= closes + CARRIED_KEPT_S) carried.delete(k);
    // The ballots first: a box stopped between the two must not remember a ticket whose ballot it does not hold.
    await writeHeld();
    await writeTickets();
    return writeCarried();
  }));

  /**
   * Takes a sealed ballot. One sealed to this box is opened and kept like any
   * ballot. One sealed to a box this one passes on to is held, unread, until
   * the next collection. Nothing about its sender or its time is kept.
   */
  async function pass(passed) {
    const no = (status, message) => ({ status, ok: false, message });
    if (!B.isPassedBallot(passed)) return no(400, 'this is not a sealed ballot');
    const mine = B.openPassed(handinKey, passed);
    if (mine !== null) return handIn(mine);
    await refresh();
    const to = trimSlash(passed.to);
    if (!settings.peers.includes(to)) return no(400, 'this box does not pass ballots on to that box');
    if (!serves(settings, passed.contract)) return no(404, 'this box does not serve that ballot');
    if (passed.poll_id > MAX_POLLS) return no(404, 'this box does not know that poll');
    const busy = () => no(429, 'this box is busy; try again in a minute, or use another box');
    if (budget.passes-- <= 0 || held.length >= MAX_HELD) return busy();
    if (held.filter((h) => h.contract === passed.contract && h.poll_id === passed.poll_id).length >= MAX_HELD_PER_POLL) return busy();
    // A sealed ballot comes from its voter's own address: nothing is asked of the organizer's node now.
    const poll = knownPoll(passed.contract, passed.poll_id);
    if (!poll) return no(429, NOT_READY);
    const t = now();
    if (t >= poll.closes_at) return no(409, 'The poll is closed');
    // This box cannot read what it carries. The ticket shows it comes from someone on the roll, once per
    // voter: no one fills the box with junk, and the other box cannot make a group of one real ballot.
    const ticket = passed.ticket;
    if (!ticket) return no(400, 'a sealed ballot needs its ticket');
    if (!ticket.envelopes.includes(B.envelopeHash(passed.sealed))) return no(400, 'the ticket is not for this sealed ballot');
    const root = await votingRoll(passed.contract, poll);
    if (root === null) return no(429, NOT_READY);
    if (BigInt(ticket.root) !== root) return no(400, 'Unknown roll');
    const valid = await B.verifyMembership(VERIFICATION_KEY, {
      root, nullifier: BigInt(ticket.nullifier), points: ticket.points.map(BigInt), message: B.ticketMessage(ticket.envelopes), scope: B.ticketScope(poll.scope),
    });
    if (!valid) return no(400, 'Invalid ticket');
    // One sealed ballot per voter and poll, also after it has gone on: the same one again is already taken care of.
    const ticketKey = `${passed.contract} ${passed.poll_id} ${ticket.nullifier}`.toLowerCase();
    const envelope = B.envelopeHash(passed.sealed);
    const taken = tickets.get(ticketKey);
    if (taken && taken[0] !== envelope) return no(409, 'This voter has already voted');
    if (!taken && tickets.size >= MAX_TICKETS) return busy();
    const last = B.lastCollection(poll.closes_at, rules);
    if (!taken) {
      tickets.set(ticketKey, [envelope, poll.closes_at]);
      const pollKey = `${passed.contract}/${passed.poll_id}`.toLowerCase();
      carried.set(pollKey, [(carried.get(pollKey)?.[0] ?? 0) + 1, poll.closes_at]);
      // What is kept says which collection, never when it came: after the last collection that is the last
      // collection's time. And it goes to a place picked by chance, so the file's order is not the order of arrival.
      const entry = { contract: passed.contract, poll_id: passed.poll_id, to, sealed: passed.sealed, due: Math.floor(t >= last ? last : B.collectionFor(poll.closes_at, t, rules)), closes_at: poll.closes_at };
      // Held already without its ticket: the box was stopped between writing the two files. Twice would make a group of two look like three.
      if (!held.some((h) => h.sealed === entry.sealed)) held.splice(B.shuffled([...held.keys(), held.length])[0], 0, entry);
      await saveHeld();
    }
    // After the last collection nothing waits.
    if (t >= last) void forward().catch(() => {});
    return { status: 200, ok: true, message: 'held', by: Math.ceil(B.onLedgerBy(poll.closes_at, t, rules)) };
  }

  /**
   * Passes on the sealed ballots whose collection has come, shuffled, to the
   * box they are sealed to. This box will later open the same voters' ballots,
   * sent the other way round. So it passes a poll's ballots on only in groups
   * of `least` or more, as the other box does: each then knows a group of
   * ballots and the group of addresses they came from, never which is whose.
   * After a poll's last collection whatever is left goes, however few.
   */
  let forwarding = Promise.resolve();
  let pairError = ''; // why the last try to pass ballots on failed, or ''
  function forward() {
    const run = forwarding.then(async () => {
      const t = now();
      // A ballot whose poll has closed can no longer be handed in: it is dropped.
      const stale = held.filter((h) => t >= h.closes_at);
      const come = held.filter((h) => h.due <= t && t < h.closes_at);
      const group = (h) => `${h.to} ${h.contract} ${h.poll_id}`;
      const size = new Map();
      for (const h of come) size.set(group(h), (size.get(group(h)) ?? 0) + 1);
      const due = come.filter((h) => size.get(group(h)) >= rules.least || t >= B.lastCollection(h.closes_at, rules));
      for (const to of new Set(due.map((h) => h.to))) {
        const batch = B.shuffled(due.filter((h) => h.to === to));
        for (let i = 0; i < batch.length; i += MAX_BATCH) {
          const part = batch.slice(i, i + MAX_BATCH);
          try {
            const text = JSON.stringify({ sealed: part.map(({ contract, poll_id, sealed }) => ({ contract, poll_id, to, sealed })) });
            const res = await fetch(`${to}/sealed`, {
              method: 'POST',
              headers: { 'content-type': 'application/json', [PASS_HEADER]: await signPass(text) },
              body: text,
              signal: AbortSignal.timeout(PASS_TIMEOUT_MS),
            });
            if (!res.ok) {
              // It answered and would not take this request: the ballots stay, and the others are still tried.
              pairError = `the box at ${to} answered ${res.status}`;
              continue;
            }
            // It says which ballots it could not look at just now (busy, or its node did not answer): those stay too.
            const answer = await res.json().catch(() => null);
            if (answer?.ok !== true || !Array.isArray(answer.again)) {
              // Not a box's answer, whatever its status (a "back soon" page of the web front): nothing was taken.
              pairError = `the box at ${to} did not answer as a box`;
              continue;
            }
            const again = new Set(answer.again);
            held = held.filter((h) => !part.includes(h) || again.has(part.indexOf(h)));
            pairError = again.size > 0 ? `the box at ${to} could not take ${again.size} ballots yet` : '';
          } catch (err) {
            // That box is away: the ballots stay here and go with the next tick.
            pairError = String(err?.message ?? err).slice(0, 200);
            break;
          }
        }
      }
      if (stale.length > 0) held = held.filter((h) => !stale.includes(h));
      letGo(stale.length, 'still sealed, and could not be passed on to the other box before their vote closed');
      if (stale.length > 0 || due.length > 0) await saveHeld();
    });
    forwarding = run.catch(() => {});
    return run;
  }

  // ── Knowing the partner ──
  // Anyone can send to /sealed. So that a stranger cannot use up the partner's room, a box signs what it
  // passes on, with a key it makes each time it starts and shows at /handin. The partner reads that key at
  // the address its keeper named (`peer`), so the keepers have nothing to exchange. A request whose
  // signature is missing or wrong is still taken, from a small budget of its own.
  const PASS_HEADER = 'x-ballot-box-pass';
  const passPair = await crypto.subtle.generateKey(P256, false, ['sign', 'verify']);
  const passKey = Buffer.from(await crypto.subtle.exportKey('raw', passPair.publicKey)).toString('base64url');
  const SIGNED = { name: 'ECDSA', hash: 'SHA-256' };
  const passText = (time, text) => new TextEncoder().encode(`gloki-ballot-sealed-1\n${time}\n${text}`);
  async function signPass(text) {
    const time = Math.floor(now());
    return `${time}.${Buffer.from(await crypto.subtle.sign(SIGNED, passPair.privateKey, passText(time, text))).toString('base64url')}`;
  }
  const partnerKeys = new Map(); // url -> the key its box shows
  async function learnPartners() {
    await Promise.all(settings.peers.map(async (url) => {
      try {
        const res = await fetch(`${url}/handin`, { signal: AbortSignal.timeout(10_000) });
        const { pass_key: key } = await res.json();
        if (typeof key === 'string') partnerKeys.set(url, await crypto.subtle.importKey('raw', Buffer.from(key, 'base64url'), P256, false, ['verify']));
      } catch {
        // Away, or no box: the key known before stays, and the box looks again.
      }
    }));
    for (const url of [...partnerKeys.keys()]) if (!settings.peers.includes(url)) partnerKeys.delete(url);
  }
  let learned = 0; // when the keys were last asked for because a signature did not fit
  async function signedByPartner(header, text) {
    const [, time, signature] = String(header ?? '').match(/^(\d{1,12})\.([A-Za-z0-9_-]{86})$/) ?? [];
    if (!time || Math.abs(now() - Number(time)) > PASS_SKEW_S) return false;
    const fits = async () => {
      for (const key of partnerKeys.values()) if (await crypto.subtle.verify(SIGNED, key, Buffer.from(signature, 'base64url'), passText(time, text))) return true;
      return false;
    };
    if (await fits()) return true;
    // The partner has started again since and has a new key: looked up, but not more often than strangers' junk may ask for.
    if (now() - learned < 10) return false;
    learned = now();
    await learnPartners();
    return fits();
  }

  /**
   * Takes a collection's sealed ballots from another box. Says how many it
   * kept, and which it could not look at just now (`again`, by their place in
   * the request): the other box keeps those and passes them on again. One it
   * refuses for good (not sealed to this box, not a valid ballot, already
   * voted) is not named: the other box lets go of it.
   */
  async function takeBatch(list, signed) {
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_BATCH) return { status: 400, ok: false, message: 'not a batch of sealed ballots' };
    if (budget[signed ? 'batches' : 'unsignedBatches']-- <= 0) return { status: 429, ok: false, message: 'this box is busy; try again in a minute' };
    let taken = 0;
    const again = [];
    const polls = new Set();
    for (const [i, passed] of list.entries()) {
      if (!B.isPassedBallot(passed)) continue;
      const code = B.openPassed(handinKey, passed);
      if (code === null) continue;
      let out;
      try {
        out = await handIn(code, { turnNow: false, from: signed ? 'batchChecks' : 'unsignedChecks' });
      } catch {
        out = { status: 502, ok: false };
      }
      if (out.ok) {
        taken += 1;
        polls.add(pollKey(passed.contract, passed.poll_id));
      } else if (out.status === 429 || out.status === 404 || out.status >= 500) {
        again.push(i);
      }
    }
    // After the last collection nothing waits; before it, the box's own tick hands in after the grace.
    for (const key of polls) {
      const [contract, id] = key.split('/');
      // Not waited for: the ballots are saved here, and the other box has others to pass on.
      if (now() >= B.lastCollection(pool.closes?.[key] ?? Infinity, rules) + rules.grace) void turn(contract, Number(id)).catch(() => {});
    }
    return { status: 200, ok: true, message: 'taken', taken, again };
  }

  /** Starts a piece of work, unless that same work is still going: then that one is waited for. */
  const going = new Map();
  function once(name, work) {
    if (!going.has(name)) going.set(name, work().finally(() => going.delete(name)));
    return going.get(name);
  }

  /**
   * The carrier's and the opener's regular work: pass on what is due, hand in
   * what is due. Apart from the reading and counting (`look`), and each host's
   * votes apart from the others': a node that hangs or is away holds up its
   * own votes and no others.
   */
  async function collect() {
    // Handed in, and only the file could not be written (a full disk): written now, and then all is well again.
    const written = [...handinFailures.keys()].filter((key) => !pool.ballots.some((b) => b.key === key));
    if (written.length > 0) await savePool().then(() => written.forEach((key) => handinFailures.delete(key)), () => {});
    const byHost = Map.groupBy(new Set(pool.ballots.map((b) => b.key)), (key) => hostOf(key.split('/')[0]));
    await Promise.all([
      once('pass on', () => forward().then(() => { state.saving = ''; }, (err) => { state.saving = String(err?.message ?? err); })),
      ...[...byHost].map(([host, keys]) => once(`hand in ${host}`, async () => {
        for (const key of keys) {
          const [contract, id] = key.split('/');
          await turn(contract, Number(id)).catch(() => {}); // noted in handinFailures
        }
      })),
    ]);
  }

  // ── Counting, and the closing note ──
  // For every poll it serves, the box notes how many ballots the ledger held
  // when the poll's round came out. A ballot that turns up after that was let
  // in late by the host's clock: the count will include it, and anyone who
  // compares the two numbers will see it.
  const closings = new Map(); // "contract/poll" -> { cast_at_close, noted_at }
  const finished = new Set();
  const state = { settings: '', saving: '' }; // why box.json could not be read, or the sealed ballots not saved, or ''
  const saveEnds = saver(join(dir, 'ends.json'), () => ends);
  const overLooked = new Map(); // contract -> when the box last looked at a vote that is over
  const hosts = new Map(); // host -> { failure }: what went wrong on the last round of its votes

  /** Reads every vote and counts what is due, each host's votes in turn and the hosts side by side. */
  function look() {
    const byHost = Map.groupBy(settings.contracts.map((c) => c.id), hostOf);
    for (const host of [...hosts.keys()]) if (!byHost.has(host)) hosts.delete(host);
    return Promise.all([...byHost].map(([host, contracts]) => once(`look ${host}`, async () => {
      if (!hosts.has(host)) hosts.set(host, { failure: '' });
      const round = hosts.get(host);
      let failure = '';
      for (const contract of contracts) {
        // Nothing more can be done for a vote that is over: its organizer's node may be gone.
        const over = isOver(ends[contract], now());
        if (over && Date.now() - (overLooked.get(contract) ?? 0) < overLookMs) continue;
        if (over) overLooked.set(contract, Date.now());
        // One vote or poll that fails must not keep the box from the others: note it and go on.
        await lookAtVote(contract, (err) => {
          if (over) return;
          failure ||= `vote ${contract}: ${quiet(err)}`;
          round.failure = failure;
        });
      }
      round.failure = failure;
    })));
  }

  /** Writes down when a vote is over, once every poll of it has been read; until then its end is not known. */
  async function noteEnd(contract, total) {
    const all = Array.from({ length: total }, (_, i) => untils.get(`${contract}/${i + 1}`));
    const known = total > 0 && all.every((u) => u !== undefined);
    const had = ends[contract];
    if (known) {
      const until = Math.max(...all);
      if (had?.until === until && had.polls === total) return;
      ends[contract] = { until, polls: total };
    } else {
      if (!had || had.polls >= total) return;
      delete ends[contract];
    }
    await saveEnds().catch((err) => {
      // Not on disk, where `busy` reads it: noted again on the next round.
      if (had) ends[contract] = had;
      else delete ends[contract];
      throw err;
    });
  }

  async function lookAtVote(contract, failed) {
    let total;
    try {
      total = Math.min(MAX_POLLS, Number(await ibc.read(contract, 'poll_count')));
    } catch (err) {
      return failed(err);
    }
    for (let id = 1; id <= total; id++) {
      const key = `${contract}/${id}`;
      if (finished.has(key)) continue;
      try {
        let poll;
        try {
          poll = await pollOf(contract, id);
        } catch (err) {
          // A poll the box cannot make sense of never changes: it is left alone for good.
          if (err instanceof B.BallotError) finished.add(key);
          else failed(err);
          continue;
        }
        if (!onOwnChain(poll.timelock)) {
          finished.add(key);
          continue;
        }
        const t = now();
        // While voting is open: what the ballot is about, the roll the ballots are made for, and the ballots the ledger holds.
        if (t < poll.closes_at) {
          if (!subjects.has(contract)) subjects.set(contract, String(await ibc.read(contract, 'subject')));
          if ((await votingRoll(contract, poll, true)) !== null) await lookAtLedger(contract, id);
        } else {
          ledgers.delete(key);
          rolls.delete(key);
        }
        if (t < B.opensAt(poll)) continue;
        const record = await ibc.read(contract, 'get_poll', { poll_id: id });
        if (!closings.has(key)) closings.set(key, { cast_at_close: Number(record.cast), noted_at: Math.floor(t) });
        const sealed = Number(record.cast) - Number(record.counted) - Number(record.spoiled);
        if (t >= poll.opening_ends_at) {
          finished.add(key);
          continue;
        }
        if (sealed === 0) continue; // nothing to open now; a late ballot may still arrive before opening ends
        let signature;
        try {
          signature = await roundOf(poll.timelock.round);
        } catch {
          // The round is due and not out: the daemons are a moment behind, or
          // one of them is down. /health says which; the next tick tries again.
          continue;
        }
        await countWith(ibc, contract, poll, signature);
      } catch (err) {
        failed(err);
      }
    }
    try {
      await noteEnd(contract, total);
    } catch (err) {
      failed(err);
    }
  }

  // What is wrong, for the box's own log: said when it changes, and only on the box's own rounds, so that
  // a line's time shows no ballot's arrival. Long strings go: no serial number or ballot is printed.
  const quiet = (err) => String(err?.message ?? err).slice(0, 300).replace(/[A-Za-z0-9_-]{32,}/g, '…');
  const countFailure = () => state.settings || state.saving || [...hosts.values()].find((h) => h.failure)?.failure || '';
  let said = '';
  function report() {
    const [first] = handinFailures;
    const wrong = [countFailure(), first ? `ballots of vote ${first[0]} could not be put on the ledger: ${quiet(first[1])}` : ''].filter(Boolean).join('; ');
    if (wrong === said) return;
    console.error(wrong ? `not ok: ${wrong}` : 'ok again');
    said = wrong;
  }

  async function tick() {
    try {
      await refresh();
      state.settings = '';
    } catch (err) {
      // The box goes on with the settings it has.
      state.settings = `box.json could not be read: ${quiet(err)}`;
    }
    const reported = setTimeout(report, 5_000); // also while a node hangs
    reported.unref();
    await Promise.all([collect(), look()]);
    clearTimeout(reported);
    report();
  }
  // Whatever goes wrong on a round, it must not end the program: other votes go on.
  const round = () => void tick().catch((err) => console.error(`a round failed: ${quiet(err)}`));
  const ticker = tickMs > 0 ? setInterval(round, tickMs) : null;
  ticker?.unref();
  // A box that starts again knows no poll until it has looked: it looks at once, not when the first ballot comes.
  if (tickMs > 0) {
    setTimeout(round, 0);
    void learnPartners();
  }

  // ── Looking at the partner ──
  // A box cannot report its own outage, so each box of a pair looks at the other every few
  // minutes and says in its /health what it found (`peers`). Whatever watches the boxes from
  // outside then hears of a partner that is down, or that does not carry a vote this box carries
  // (a /health that says ok cannot show that).
  const peerSeen = new Map(); // url -> 'ok' | 'down' | 'missing a vote' | 'reads a vote differently'
  const peerMissing = new Map(); // url -> Map("contract/poll" -> when first missing)
  async function lookAtPeers() {
    await learnPartners();
    const t = now();
    const votes = [];
    for (const [key, poll] of polls) {
      if (!(t < poll.closes_at)) continue;
      const [contract, id] = key.split('/');
      if (!serves(settings, contract)) continue;
      const digest = digestOf(contract, Number(id));
      if (digest) votes.push({ contract, poll: Number(id), digest });
    }
    for (const url of settings.peers) {
      if (!peerMissing.has(url)) peerMissing.set(url, new Map());
      peerSeen.set(url, await lookAtPeer(url, votes, peerMissing.get(url), { at: t }));
    }
    for (const url of [...peerSeen.keys()]) if (!settings.peers.includes(url)) peerSeen.delete(url);
  }
  const peerTicker = tickMs > 0 ? setInterval(() => void lookAtPeers().catch(() => {}), PEER_CHECK_MS) : null;
  peerTicker?.unref();

  // ── Its node's version ──
  // Looked at on a timer, never because someone asked: /health only reports what was found.
  let client = 'ok';
  async function lookAtNode() {
    try {
      client = clientFits(await nodeInfo(settings.node, fetcher));
    } catch {
      // A node that does not answer shows as `node` in /health; the version is looked at again next time.
    }
  }
  const nodeTicker = tickMs > 0 ? setInterval(() => void lookAtNode(), NODE_CHECK_MS) : null;
  nodeTicker?.unref();
  await lookAtNode();

  async function health() {
    const out = { ok: true, version: BOX_VERSION, started_at: STARTED_AT, client_api: API_VERSION, agent: ibc.agent, chain: chain.hash, serving: settings.contracts.length, node: 'ok', client, beacon: 'ok', count: countFailure() ? 'failing' : 'ok', ledger: handinFailures.size > 0 ? 'failing' : 'ok' };
    // Not part of `ok`: nothing is left to do for the first, and the second waits for the keeper to look at the files.
    if (dropped > 0) out.dropped = dropped;
    const aside = await filesSetAside(dir);
    if (aside.length > 0) out.set_aside = aside;
    // What the updater last did (release/updater.mjs writes it): not part of `ok`.
    const update = await readJsonOr(join(dir, 'update.json'), null).catch(() => null);
    if (update && typeof update === 'object') out.update = update;
    // "waiting": this box holds sealed ballots it could not pass on to its partner when it last tried.
    if (settings.peers.length > 0) out.pair = pairError ? 'waiting' : 'ok';
    // What this box found when it last looked at each partner; not part of `ok`, which is about this box alone.
    if (peerSeen.size > 0) out.peers = Object.fromEntries(peerSeen);
    try {
      // A node that takes the question and never answers must not keep /health from saying so.
      await withTimeout(ibc.exists(), HEALTH_MS, 'the node');
    } catch {
      out.node = 'unreachable';
    }
    try {
      const latest = await drandJson(`${settings.drand.url}/${chain.hash}/public/latest`);
      const expected = B.firstRoundFrom(chain, now()) - 1;
      // Two periods of slack: a round takes a moment to be signed by every box.
      if (!(latest.round >= expected - 2)) out.beacon = `behind (round ${latest.round} of ${expected})`;
    } catch {
      out.beacon = 'unreachable';
    }
    // "behind" still works, and is not part of `ok`; "refused" means the box stops at its next restart.
    out.ok = out.node === 'ok' && !client.startsWith('refused') && out.beacon === 'ok' && out.count === 'ok' && out.ledger === 'ok';
    return out;
  }

  const HTML_CSP = { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" };
  const server = createServer(async (req, res) => {
    const send = (status, type, text, extra = {}) => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', ...extra });
      res.end(text);
    };
    const json = (status, value) => send(status, 'application/json', JSON.stringify(value), { 'access-control-allow-origin': '*' });
    try {
      const path = new URL(req.url, 'http://box').pathname;
      if (req.method === 'OPTIONS') return send(204, 'text/plain', '', { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400' });
      if (req.method === 'GET' && path === '/') return send(200, 'text/html; charset=utf-8', PAGE(), HTML_CSP);
      if (req.method === 'POST' && path === '/') {
        const code = (new URLSearchParams(await body(req)).get('code') ?? '').trim();
        let out;
        try {
          out = B.isPassCode(code) ? await pass(B.decodePassCode(code)) : await handIn(code);
        } catch (err) {
          if (!(err instanceof B.BallotError)) throw err;
          out = { status: 400, ok: false, message: err.message };
        }
        const text = !out.ok ? `Not accepted: ${escapeHtml(out.message)}`
          : out.message === 'held' ? `The box has your ballot. It goes onto the record together with others, by ${new Date(out.by * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC at the latest.`
            : `Your ballot is in the box (${out.message}).`;
        return send(out.status, 'text/html; charset=utf-8', PAGE(text), HTML_CSP);
      }
      if (req.method === 'POST' && (path === '/ballot' || path === '/serve')) {
        let sent = {};
        try {
          sent = JSON.parse(await body(req)) ?? {};
        } catch (err) {
          if (err.status) throw err;
        }
        const out = path === '/serve' ? await startServing(sent.contract, sent.server, sent.agent) : await handIn(String(sent.code ?? ''));
        return json(out.status, { ok: out.ok, message: out.message, ...(out.by ? { by: out.by } : {}) });
      }
      if (req.method === 'POST' && (path === '/pass' || path === '/sealed')) {
        let text = '';
        let sent = {};
        try {
          text = await body(req, path === '/sealed' ? MAX_BATCH_BODY : MAX_BODY);
          sent = JSON.parse(text) ?? {};
        } catch (err) {
          if (err.status) throw err;
        }
        const out = path === '/pass' ? await pass(sent) : await takeBatch(sent.sealed, await signedByPartner(req.headers[PASS_HEADER], text));
        return json(out.status, { ok: out.ok, message: out.message, ...(out.by ? { by: out.by } : {}), ...(out.taken !== undefined ? { taken: out.taken, again: out.again } : {}) });
      }
      if (req.method === 'GET' && path === '/handin') return json(200, { key: B.handinPublicKey(handinKey), rules, pass_key: passKey });
      // How this box read a vote: answered from what it holds, never by asking the organizer's node.
      const vote = path.match(/^\/vote\/(0x[0-9a-f]{64})\/([1-9][0-9]{0,8})$/);
      if (req.method === 'GET' && vote) {
        const digest = digestOf(vote[1], Number(vote[2]));
        return digest ? json(200, { digest }) : json(429, { message: NOT_READY });
      }
      if (req.method === 'GET' && path === '/health') {
        const out = await health();
        return json(out.ok ? 200 : 503, out);
      }
      // drand's own HTTP form, for this box's chain only.
      if (req.method === 'GET' && path === `/${chain.hash}/info`) {
        return json(200, { public_key: chain.public_key, period: chain.period, genesis_time: chain.genesis_time, hash: chain.hash, groupHash: chain.group_hash, schemeID: chain.schemeID, metadata: { beaconID: chain.beacon_id } });
      }
      const round = path.match(/^\/([0-9a-f]{64})\/public\/([1-9][0-9]{0,15})$/);
      if (req.method === 'GET' && round && round[1] === chain.hash) {
        const n = Number(round[2]);
        // The daemons never sign a round before its time; the box does not even ask them to.
        if (B.roundTime(chain, n) > now()) return json(425, { message: 'this round is not due yet' });
        const wanted = rounds.has(n) || [...polls.values()].some((p) => p.timelock.round === n);
        if (!wanted && budget.rounds-- <= 0) return json(429, { message: 'this box is busy; try again in a minute' });
        try {
          return json(200, { round: n, signature: await roundOf(n) });
        } catch {
          // Due, and the daemons have not made it: a moment behind, or one of them is down.
          return json(503, { message: 'this round is not out yet' });
        }
      }
      // How many voters gave this box a sealed ballot to carry for a poll: only once the poll has closed.
      const carriedFor = path.match(/^\/carried\/(0x[0-9a-f]{64})\/([1-9][0-9]{0,8})$/);
      if (req.method === 'GET' && carriedFor) {
        const key = `${carriedFor[1]}/${Number(carriedFor[2])}`;
        const entry = carried.get(key);
        const poll = polls.get(key);
        const closes = entry?.[1] ?? poll?.closes_at;
        // One answer until the box knows the poll has closed, whether it carried anything or not: before the
        // close nothing here may tell a poll that has sealed ballots from one that has none.
        if (closes === undefined || now() < closes) return json(425, { message: 'this box cannot say until it knows the poll has closed' });
        return json(200, { voters: entry?.[0] ?? 0 });
      }
      const closing = path.match(/^\/closings\/(0x[0-9a-f]{64})\/([1-9][0-9]{0,8})$/);
      if (req.method === 'GET' && closing) {
        const note = closings.get(`${closing[1]}/${closing[2]}`);
        return note ? json(200, note) : json(404, { message: 'this box has no closing note for that poll' });
      }
      return json(404, { message: 'not found' });
    } catch (err) {
      return json(err.status ?? 500, { ok: false, message: err.status ? err.message : 'the box failed' });
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, host, resolve));
  return {
    server,
    agent: ibc.agent,
    chain,
    port: server.address().port,
    tick,
    /** Looks at the partner boxes now (for checks). */
    lookAtPeers,
    /** How many reads this box has asked of its node (for checks). */
    reads: () => nodeReads,
    stop: async () => {
      clearInterval(refill);
      if (ticker) clearInterval(ticker);
      if (nodeTicker) clearInterval(nodeTicker);
      if (peerTicker) clearInterval(peerTicker);
      await new Promise((resolve) => server.close(resolve));
      ibc.close();
    },
  };
}

// ─── Starting, checking, waiting for a quiet time ────────────────────────────

/**
 * A stand-in for a box that could not start: it answers /health with why
 * (503, `start: "failed"`), and everything else with 503. Without it the web
 * front answers 502 and nobody outside can tell a box that is off from one
 * whose node refuses it.
 */
export async function standIn(port, host, reason) {
  const body = JSON.stringify({ ok: false, start: 'failed', reason, version: BOX_VERSION, client_api: API_VERSION, retry_s: Math.round(START_RETRY_MS / 1000) });
  const server = createServer((req, res) => {
    // Compared as it stands: an odd address must not end the program that explains.
    const path = String(req.url).split('?')[0];
    res.writeHead(503, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' });
    res.end(path === '/health' ? body : JSON.stringify({ ok: false, message: 'this box could not start; its /health says why' }));
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, host, resolve));
  return server;
}

/**
 * Starts the box; if it cannot, says why on /health and tries again a minute
 * later, for as long as it takes. A box that exits instead is restarted by
 * systemd in a loop that nobody outside can see into.
 */
export async function serveOrExplain(dir, port, host, { retryMs = START_RETRY_MS, signal, ...options } = {}) {
  for (;;) {
    try {
      return await serve(dir, port, host, options);
    } catch (err) {
      if (err?.code === 'EADDRINUSE') throw err;
      const reason = startFailure(err);
      console.error(`the box could not start: ${String(err?.message ?? err)}`);
      const stand = await standIn(port, host, reason);
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, retryMs);
        signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      stand.closeAllConnections?.();
      await new Promise((resolve) => stand.close(resolve));
      if (signal?.aborted) throw new Error('stopped');
    }
  }
}

/**
 * Would this box start and work? What `serve` needs, looked at without
 * serving: run before a restart (the updater does), so a box is never stopped
 * for a version that cannot start. Returns [{ what, level: 'ok' | 'warn' | 'fail', text }].
 */
export async function check(dir, { fetcher = fetch } = {}) {
  const out = [];
  const say = (what, level, text) => out.push({ what, level, text });
  let settings;
  try {
    settings = await readSettings(dir);
    await loadAgentKey(dir);
    // Only read: `check` runs beside a box that may be serving. A box from before hand-in keys makes its own when it starts.
    const handinKey = await readFile(join(dir, 'handin.key'), 'utf8').catch((err) => { if (err.code !== 'ENOENT') throw err; });
    say('settings', 'ok', handinKey === undefined ? 'box.json and agent.key read; handin.key is made when the box starts' : 'box.json, agent.key and handin.key read');
  } catch (err) {
    say('settings', 'fail', `cannot read the box's settings or keys: ${err.message}`);
    return out;
  }
  try {
    const fits = clientFits(await nodeInfo(settings.node, fetcher));
    say('client', fits === 'ok' ? 'ok' : fits.startsWith('behind') ? 'warn' : 'fail', fits === 'ok' ? `the node serves this box's ibc client (API ${API_VERSION})` : fits);
  } catch (err) {
    say('node', 'fail', `the node at ${settings.node} does not answer: ${err.message}`);
  }
  if (isLoopback(settings.node)) say('node address', 'warn', LOOPBACK_HINT);
  if (!out.some((o) => o.level === 'fail')) {
    try {
      const { ibc } = await connect(dir);
      try {
        const there = await ibc.exists();
        say('agent', there ? 'ok' : 'fail', there ? `the box's agent ${ibc.agent} is on its node` : 'the box\'s agent is not on its node');
      } finally {
        ibc.close();
      }
    } catch (err) {
      say('agent', 'fail', startFailure(err));
    }
  }
  try {
    const chain = await drandChain(settings.drand.url, settings.drand.hash);
    const latest = await drandJson(`${settings.drand.url}/${chain.hash}/public/latest`);
    const expected = B.firstRoundFrom(chain, now()) - 1;
    say('drand', latest.round >= expected - 2 ? 'ok' : 'warn', latest.round >= expected - 2 ? `the daemon serves chain ${chain.hash.slice(0, 12)}…, up to date` : `the daemon is behind (round ${latest.round} of ${expected}): is the other steward's daemon up?`);
  } catch (err) {
    say('drand', 'fail', `the drand daemon: ${err.message}`);
  }
  if ((settings.organizers ?? []).length === 0) say('organizers', 'warn', 'this box serves no organizer yet (allow <dir> <agent> <node>)');
  for (const url of settings.peers ?? []) {
    try {
      const res = await fetcher(`${url}/health`, { signal: AbortSignal.timeout(20_000) });
      // Whatever it answers, this box still starts.
      say(`partner ${url}`, res.status === 200 ? 'ok' : 'warn', res.status === 200 ? 'answers' : res.status === 503 ? 'answers that it is not ok' : `answers ${res.status}`);
    } catch (err) {
      say(`partner ${url}`, 'warn', `does not answer (${err.message}); this box still starts`);
    }
  }
  return out;
}

/**
 * The votes this box carries that are open, or closed and not yet counted
 * to the end (until each poll's opening_ends_at). An update or a restart waits
 * until there are none. Returns [{ contract, poll, until }].
 *
 * Where a vote cannot be read (its organizer's node is gone, or this box's own
 * node refuses its client or is away) the running box's own note of when the
 * vote is over (ends.json) answers. Without a note there is no telling: this
 * throws, unless another vote is known to be running. It writes nothing.
 */
export async function busy(dir) {
  const settings = await readSettings(dir);
  const ends = await readEnds(dir);
  const t = now();
  const out = [];
  let unknown = null;
  const byNote = (contract, err) => {
    const end = ends[contract];
    if (!end) unknown ??= new Error(`could not read vote ${contract}, and this box has no note of when it is over: ${err.message}. If its organizer's node is gone for good: box.mjs leave <dir> ${contract}`);
    else if (!isOver(end, t)) out.push({ contract, poll: end.polls, until: end.until });
  };
  let ibc;
  try {
    ({ ibc } = await connect(dir));
  } catch (err) {
    if (err?.stage === 'settings') throw err;
    for (const { id } of settings.contracts) byNote(id, err);
  }
  if (ibc) {
    const hosts = Map.groupBy(settings.contracts, (c) => nodeAddress(c.host) || c.id);
    try {
      await Promise.all([...hosts.values()].map(async (contracts) => {
        let gone = null; // a host that did not answer for one vote is not waited for again
        for (const { id: contract } of contracts) {
          if (gone && ends[contract]) {
            byNote(contract, gone);
            continue;
          }
          try {
            const found = [];
            const read = (...args) => withTimeout(ibc.read(contract, ...args), READ_MS, 'the node');
            const total = Math.min(MAX_POLLS, Number(await read('poll_count')));
            for (let id = 1; id <= total; id++) {
              const until = Number((await read('get_poll', { poll_id: id }))?.opening_ends_at);
              if (Number.isFinite(until) && t < until) found.push({ contract, poll: id, until });
            }
            out.push(...found);
          } catch (err) {
            gone = err;
            byNote(contract, err);
          }
        }
      }));
    } finally {
      ibc.close();
    }
  }
  if (out.length === 0 && unknown) throw unknown;
  return out;
}

// ─── Command line ────────────────────────────────────────────────────────────

// Run as a program, also through a link (the installer starts the box as /opt/gloki-ballot-box/current/…,
// a link to the release's folder): Node names a module by its real path, so the path given is resolved first.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [command, dir, ...rest] = process.argv.slice(2);
  if (command === 'init' && dir && rest.length >= 2) {
    const made = await init(dir, ...rest);
    console.log(`box agent:  ${made.agent}`);
    console.log(`drand chain: ${made.chain.hash} (one round every ${made.chain.period} s)`);
  } else if (command === 'allow' && (rest.length === 2 || rest[0] === '*')) {
    await allow(dir, rest[0], rest[1]);
    console.log(rest[0] === '*' ? 'this box now serves anyone\'s ballots (for trying it out only)' : `this box now serves ballots organized by ${rest[0]} on ${rest[1]}`);
  } else if (command === 'peer' && rest.length === 1) {
    await peer(dir, rest[0]);
    console.log(`this box now passes sealed ballots on to ${trimSlash(rest[0])}`);
  } else if (command === 'join' && rest.length === 3) {
    await joinContract(dir, ...rest);
    console.log(`serving ${rest[2]}`);
  } else if (command === 'leave' && rest.length === 1) {
    await leave(dir, rest[0]);
    console.log(`this box no longer carries ${rest[0]}`);
  } else if (command === 'serve' && dir) {
    const box = await serveOrExplain(dir, Number(rest[0] ?? 2700), process.env.BOX_HOST ?? '127.0.0.1');
    console.log(`ballot box ${BOX_VERSION}, agent ${box.agent}, on port ${box.port}, chain ${box.chain.hash}`);
  } else if (command === 'check' && dir) {
    const found = await check(dir);
    for (const f of found) console.log(`${f.level === 'ok' ? 'ok  ' : f.level === 'warn' ? 'warn' : 'FAIL'}  ${f.what}: ${f.text}`);
    process.exit(found.some((f) => f.level === 'fail') ? 1 : 0);
  } else if (command === 'busy' && dir) {
    const open = await busy(dir);
    for (const v of open) console.log(`${v.contract} poll ${v.poll}: open or being counted until ${new Date(v.until * 1000).toISOString()}`);
    if (open.length === 0) console.log('no vote this box carries is open or being counted');
    // 0: quiet, an update may go ahead; 3: a vote is running.
    process.exit(open.length === 0 ? 0 : 3);
  } else if (command === 'count' && rest.length === 2) {
    console.log(JSON.stringify(await count(dir, rest[0], rest[1]), null, 2));
    await B.shutdownProver();
  } else if (command === 'status' && dir) {
    const settings = await readJson(join(dir, 'box.json'));
    const key = await loadAgentKey(dir);
    console.log(JSON.stringify({ agent: addressOf(key.publicKey), node: settings.node, drand: settings.drand, handin_key: B.handinPublicKey(await loadHandinKey(dir)), peers: settings.peers ?? [], organizers: settings.organizers, contracts: settings.contracts }, null, 2));
  } else {
    console.error('usage: box.mjs init <dir> <node url> <drand url> [chain hash] | allow <dir> <organizer agent> <organizer node url> | peer <dir> <box url> | join <dir> <host url> <host agent> <contract id> | leave <dir> <contract id> | serve <dir> [port] | count <dir> <contract id> <poll id> | status <dir> | check <dir> | busy <dir>');
    process.exit(2);
  }
}
