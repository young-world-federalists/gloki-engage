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
// to pass one on, which is why a device sends to more than one box. It sees the
// sender's network address unless the voter comes through Tor. It keeps no log
// of requests.
//
//   node tools/ballot-box/box.mjs init   <dir> <node url> <drand url> [chain hash]
//   node tools/ballot-box/box.mjs allow  <dir> <organizer agent> <organizer's node url>
//   node tools/ballot-box/box.mjs join   <dir> <host node url> <host agent> <contract id>
//   node tools/ballot-box/box.mjs serve  <dir> [port]
//   node tools/ballot-box/box.mjs count  <dir> <contract id> <poll id>
//   node tools/ballot-box/box.mjs status <dir>
//
// README.md in this folder is the steward's guide.
import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Ibc, addressOf, p256Signer } from '@ouripoupko/ibc';
import * as B from '../../src/services/ballot/index.ts';
import { ballotSource } from './source.mjs';

const VERIFICATION_KEY = JSON.parse(await readFile(new URL('../../src/services/ballot/semaphore-16.json', import.meta.url), 'utf8'));
const PAGE_SIZE = 200; // ballots per read
const BATCH_SIZE = 50; // openings per write
const MAX_CONTRACTS = 200; // ballots one box agrees to serve
const MAX_POLLS = 50; // polls of one ballot the box counts
const TICK_MS = 15_000; // how often a running box looks for polls to count

const P256 = { name: 'ECDSA', namedCurve: 'P-256' };
const MAX_BODY = 16 * 1024;
const now = () => Date.now() / 1000;
const sameAgent = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

// ─── The box's files ─────────────────────────────────────────────────────────
// box.json: settings, nothing secret. agent.key: the P-256 key of the box's
// agent on its node, readable by the owner only and never printed. The box
// holds no beacon key: the drand daemon keeps its own share in its own folder.

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function writeSettings(dir, settings) {
  const path = join(dir, 'box.json');
  await writeFile(`${path}.new`, JSON.stringify(settings, null, 2) + '\n');
  await rename(`${path}.new`, path);
}

async function loadAgentKey(dir) {
  const jwk = await readJson(join(dir, 'agent.key'));
  const privateKey = await crypto.subtle.importKey('jwk', jwk, P256, false, ['sign']);
  const b64 = (s) => Buffer.from(s, 'base64url');
  return { privateKey, publicKey: new Uint8Array([4, ...b64(jwk.x), ...b64(jwk.y)]) };
}

async function connect(dir) {
  const settings = await readJson(join(dir, 'box.json'));
  const key = await loadAgentKey(dir);
  const ibc = await Ibc.connect(settings.node, { agent: addressOf(key.publicKey), root: p256Signer(key) });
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
  const settings = { node: trimSlash(node), drand: { url: trimSlash(drandUrl), hash: chain.hash }, organizers: [], contracts: [] };
  await writeFile(join(dir, 'box.json'), JSON.stringify(settings, null, 2) + '\n', { flag: 'wx' });
  const { ibc } = await connect(dir);
  try {
    if (!(await ibc.exists())) await ibc.register();
    return { agent: ibc.agent, chain };
  } finally {
    ibc.close();
  }
}

const isNodeUrl = (url) => typeof url === 'string' && url.length <= 256 && /^https?:\/\/[^\s]+$/.test(url);

/**
 * Lets an organizer's ballots be served on request, without the steward
 * joining each one by hand. The organizer is named with their node: the box
 * then talks to that node only, whatever a request says. "*" allows anyone on
 * any node, which is for trying a box out, not for running one.
 */
export async function allow(dir, organizer, node) {
  const settings = await readJson(join(dir, 'box.json'));
  if (organizer === '*') {
    if (!settings.organizers.includes('*')) settings.organizers.push('*');
  } else {
    if (!/^0x[0-9a-fA-F]{40}$/.test(organizer)) throw new Error('an organizer is an agent id (0x and 40 hex characters), or * for anyone');
    if (!isNodeUrl(node)) throw new Error('name the organizer\'s node too: allow <dir> <organizer agent> <node url>');
    // An entry without a node is from before organizers were named with theirs: it no longer allows anyone, so it goes.
    settings.organizers = settings.organizers.filter((o) => o === '*' || (o?.agent && !sameAgent(o.agent, organizer)));
    settings.organizers.push({ agent: organizer, node: nodeAddress(node) });
  }
  await writeSettings(dir, settings);
}

/** Whether the steward allowed this organizer on this node. */
const allowed = (settings, agent, node) =>
  settings.organizers.some((o) => o === '*' || (sameAgent(o?.agent, agent) && !!o.node && nodeAddress(o.node) === nodeAddress(node)));

async function joinAsGuest(ibc, hostUrl, hostAgent, contract) {
  const joined = new Promise((resolve, reject) => {
    const timer = setTimeout(() => { off(); reject(new Error('the join did not complete in time')); }, 120_000);
    const off = ibc.onEvent((e) => {
      if (e.action !== 'join_contract') return;
      clearTimeout(timer);
      off();
      if (e.error) reject(new Error(e.error));
      else if (e.reply === false) reject(new Error(e.reason || 'the join was refused'));
      else resolve();
    });
  });
  // The node refuses a contract of any other source than the ballot's.
  await ibc.join(contract, hostUrl, hostAgent, { source: await ballotSource(), guest: true });
  await joined;
}

const serves = (settings, contract) => settings.contracts.some((c) => c.id === contract);

/** Joins a ballot contract as a guest of its host, so the box can hand ballots in and count. */
export async function joinContract(dir, hostUrl, hostAgent, contract) {
  const { settings, ibc } = await connect(dir);
  try {
    if (serves(settings, contract)) return;
    await joinAsGuest(ibc, hostUrl, hostAgent, contract);
    settings.contracts.push({ id: contract, host: trimSlash(hostUrl), agent: hostAgent });
    await writeSettings(dir, settings);
  } finally {
    ibc.close();
  }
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

async function body(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Runs a box. Returns its server and a function that stops it. */
export async function serve(dir, port = 2700, host = '127.0.0.1', { tickMs = TICK_MS } = {}) {
  const { settings, ibc } = await connect(dir);
  const chain = await drandChain(settings.drand.url, settings.drand.hash);
  if (settings.organizers.some((o) => o !== '*' && !o?.node)) console.warn('box.json lists organizers without their node; they are not served until allowed again: allow <dir> <organizer agent> <node url>');
  if (settings.organizers.includes('*')) console.warn('this box serves anyone\'s ballots ("*"): for trying it out only');
  // The steward may run `allow` or `join` while the box serves: the lists are read again before each use.
  async function refresh() {
    const onDisk = await readJson(join(dir, 'box.json'));
    settings.organizers = onDisk.organizers;
    settings.contracts = onDisk.contracts;
  }
  // Budgets a minute, over all senders: the box keeps no per-sender state.
  const LIMITS = { checks: 600, writes: 120, joins: 6 };
  let budget = { ...LIMITS };
  const refill = setInterval(() => (budget = { ...LIMITS }), 60_000);
  refill.unref();

  // ── The beacon ──
  // A finished round never changes, so each is fetched from the daemon once.
  const rounds = new Map();
  async function roundOf(n) {
    if (rounds.has(n)) return rounds.get(n);
    const { signature } = await drandJson(`${settings.drand.url}/${chain.hash}/public/${n}`);
    if (typeof signature !== 'string' || !B.checkRoundSignature(chain, n, signature)) throw new Error('the drand daemon sent a wrong signature');
    if (rounds.size >= 256) rounds.delete(rounds.keys().next().value);
    rounds.set(n, signature);
    return signature;
  }
  /** Whether a poll is sealed to this box's own chain. A running box counts no other: it fetches nothing from addresses an organizer chose. */
  const onOwnChain = (timelock) => timelock.chain.hash === chain.hash && B.isConsistentChain(timelock.chain);

  // ── What the contract holds ──
  // A poll never changes, and a root the roll once had stays known, so each is read once.
  const polls = new Map();
  const rootSizes = new Map();
  async function pollOf(contract, id) {
    const key = `${contract}/${id}`;
    if (!polls.has(key)) polls.set(key, B.pollOf(id, await ibc.read(contract, 'get_poll', { poll_id: id })));
    return polls.get(key);
  }
  async function rootSize(contract, root) {
    const key = `${contract}/${root}`;
    if (rootSizes.has(key)) return rootSizes.get(key);
    const size = Number(await ibc.read(contract, 'root_size', { root: root.toString() }));
    if (size > 0) {
      if (rootSizes.size >= 4096) rootSizes.delete(rootSizes.keys().next().value);
      rootSizes.set(key, size);
    }
    return size;
  }
  /** Whether this very ballot is on the ledger already (another box may have handed it in). */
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
    if (serves(settings, contract)) return { status: 200, ok: true, message: 'already serving' };
    if (!isNodeUrl(server) || typeof agent !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(agent)) return no(400, 'no host');
    if (!allowed(settings, agent, server)) return no(403, 'this box does not serve that organizer\'s ballots');
    if (settings.contracts.length >= MAX_CONTRACTS) return no(409, 'this box serves as many ballots as it can');
    if (budget.joins-- <= 0) return no(429, 'this box is busy; try again in a minute');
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
      try {
        await joinAsGuest(ibc, trimSlash(server), agent, contract);
        // And again from the copy the box now holds, which is the one it will write to.
        if (!sameAgent(await ibc.read(contract, 'organizer'), agent)) return no(403, 'that ballot belongs to another organizer');
      } catch {
        return no(502, 'this box could not join that ballot');
      }
      settings.contracts.push({ id: contract, host: trimSlash(server), agent });
      await writeSettings(dir, settings);
      return { status: 200, ok: true, message: 'serving' };
    });
    joining = turn.catch(() => {});
    return turn;
  }

  // ── Handing a ballot in ──
  /** Hands one ballot code in. Returns { status, ok, message }. */
  async function handIn(code) {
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
    if (budget.checks-- <= 0) return no(429, 'this box is busy; try again in a minute, or use another box');

    // Everything the contract will check, checked here first, so junk never reaches the node.
    let poll, size;
    try {
      poll = await pollOf(contract, ballot.poll_id);
      size = await rootSize(contract, ballot.root);
    } catch {
      return no(404, 'this box does not know that poll');
    }
    if (now() >= poll.closes_at) return no(409, 'The poll is closed');
    if (size === 0) return no(400, 'Unknown roll');
    if (size < poll.min_roll) return no(409, 'Too few voters are on the roll yet');
    const to = B.sealedTo(ballot.sealed_choices);
    if (!to || to.round !== poll.timelock.round || to.hash !== poll.timelock.chain.hash) return no(400, 'this ballot is not sealed to the poll\'s round');
    const message = B.ballotMessage(ballot.commitment, ballot.sealed_choices);
    if (!(await B.verifyMembership(VERIFICATION_KEY, { root: ballot.root, nullifier: ballot.nullifier, points: ballot.points, message, scope: poll.scope }))) return no(400, 'Invalid proof');
    const before = await recorded(contract, ballot);
    if (before === true) return { status: 200, ok: true, message: 'already recorded' };
    if (before === false) return no(409, 'This voter has already voted');

    if (budget.writes-- <= 0) return no(429, 'this box is busy; try again in a minute, or use another box');
    try {
      await ibc.write(contract, 'cast', B.castValues(ballot));
      return { status: 200, ok: true, message: 'recorded' };
    } catch (err) {
      // Another box may have handed in this same ballot in the meantime.
      if ((await recorded(contract, ballot)) === true) return { status: 200, ok: true, message: 'already recorded' };
      return no(409, String(err.message ?? err).replace(/^execution reverted: /, ''));
    }
  }

  // ── Counting, and the closing note ──
  // For every poll it serves, the box notes how many ballots the ledger held
  // when the poll's round came out. A ballot that turns up after that was let
  // in late by the host's clock: the count will include it, and anyone who
  // compares the two numbers will see it.
  const closings = new Map(); // "contract/poll" -> { cast_at_close, noted_at }
  const finished = new Set();
  const state = { last_tick: 0, last_error: '', counting: false };
  async function tick() {
    if (state.counting) return;
    state.counting = true;
    // One ballot or poll that fails must not keep the box from the others: note it and go on.
    let failure = '';
    const failed = (err) => { failure ||= String(err?.message ?? err).slice(0, 200); };
    try {
      await refresh();
      for (const { id: contract } of [...settings.contracts]) {
        let total = 0;
        try {
          total = Math.min(MAX_POLLS, Number(await ibc.read(contract, 'poll_count')));
        } catch (err) {
          failed(err);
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
      }
    } catch (err) {
      failed(err);
    } finally {
      state.last_error = failure;
      state.last_tick = Math.floor(now());
      state.counting = false;
    }
  }
  const ticker = tickMs > 0 ? setInterval(tick, tickMs) : null;
  ticker?.unref();

  async function health() {
    const out = { ok: true, agent: ibc.agent, chain: chain.hash, serving: settings.contracts.length, node: 'ok', beacon: 'ok', count: state.last_error ? 'failing' : 'ok' };
    try {
      await ibc.exists();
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
    out.ok = out.node === 'ok' && out.beacon === 'ok' && out.count === 'ok';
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
        const code = new URLSearchParams(await body(req)).get('code') ?? '';
        const out = await handIn(code);
        const text = out.ok ? `Your ballot is in the box (${out.message}).` : `Not accepted: ${escapeHtml(out.message)}`;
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
        return json(out.status, { ok: out.ok, message: out.message });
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
        try {
          return json(200, { round: n, signature: await roundOf(n) });
        } catch {
          // Due, and the daemons have not made it: a moment behind, or one of them is down.
          return json(503, { message: 'this round is not out yet' });
        }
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
    stop: async () => {
      clearInterval(refill);
      if (ticker) clearInterval(ticker);
      await new Promise((resolve) => server.close(resolve));
      ibc.close();
    },
  };
}

// ─── Command line ────────────────────────────────────────────────────────────

if (import.meta.url === new URL(process.argv[1] ?? '', 'file:').href) {
  const [command, dir, ...rest] = process.argv.slice(2);
  if (command === 'init' && dir && rest.length >= 2) {
    const made = await init(dir, ...rest);
    console.log(`box agent:  ${made.agent}`);
    console.log(`drand chain: ${made.chain.hash} (one round every ${made.chain.period} s)`);
  } else if (command === 'allow' && (rest.length === 2 || rest[0] === '*')) {
    await allow(dir, rest[0], rest[1]);
    console.log(rest[0] === '*' ? 'this box now serves anyone\'s ballots (for trying it out only)' : `this box now serves ballots organized by ${rest[0]} on ${rest[1]}`);
  } else if (command === 'join' && rest.length === 3) {
    await joinContract(dir, ...rest);
    console.log(`serving ${rest[2]}`);
  } else if (command === 'serve' && dir) {
    const box = await serve(dir, Number(rest[0] ?? 2700), process.env.BOX_HOST ?? '127.0.0.1');
    console.log(`ballot box ${box.agent} on port ${box.port}, chain ${box.chain.hash}`);
  } else if (command === 'count' && rest.length === 2) {
    console.log(JSON.stringify(await count(dir, rest[0], rest[1]), null, 2));
    await B.shutdownProver();
  } else if (command === 'status' && dir) {
    const settings = await readJson(join(dir, 'box.json'));
    const key = await loadAgentKey(dir);
    console.log(JSON.stringify({ agent: addressOf(key.publicKey), node: settings.node, drand: settings.drand, organizers: settings.organizers, contracts: settings.contracts }, null, 2));
  } else {
    console.error('usage: box.mjs init <dir> <node url> <drand url> [chain hash] | allow <dir> <organizer agent> <organizer node url> | join <dir> <host url> <host agent> <contract id> | serve <dir> [port] | count <dir> <contract id> <poll id> | status <dir>');
    process.exit(2);
  }
}
