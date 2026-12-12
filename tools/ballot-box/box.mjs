// A ballot box. PROTOTYPE: not audited, not for real votes.
//
// A small program a steward runs next to an ordinary ibc node. It does two jobs:
//
//   1. It hands ballots in. A voter's device sends a ballot code here (or the
//      voter pastes it into this box's page); the box submits it to the ballot
//      contract in the box's own name. The contract checks the ballot's proof,
//      not the sender, so the ledger shows the box, never the voter.
//   2. It holds one share of the timelock beacon, and signs a round only once
//      that round's time has come. A ballot can be read only with every box's
//      signature of the poll's closing round.
//
// The box can't read a ballot, can't change one (the proof covers the sealed
// text) and can't vote. It can refuse to pass one on, which is why a device
// sends to more than one box. It sees the sender's network address unless the
// voter comes through Tor. It keeps no log of requests.
//
// Before it passes a ballot on, a box checks the proof itself, so junk never
// reaches the node.
//
//   node tools/ballot-box/box.mjs init  <dir> <node url> [genesis_time period]
//   node tools/ballot-box/box.mjs join  <dir> <host node url> <host agent> <contract id>
//   node tools/ballot-box/box.mjs serve <dir> [port]
//   node tools/ballot-box/box.mjs count <dir> <contract id> <poll id>
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Ibc, addressOf, p256Signer } from '@ouripoupko/ibc';
import * as B from '../../src/services/ballot/index.ts';
import { ballotSource } from './source.mjs';

const VERIFICATION_KEY = JSON.parse(await readFile(new URL('../../src/services/ballot/semaphore-16.json', import.meta.url), 'utf8'));
const PAGE_SIZE = 200; // ballots per read
const BATCH_SIZE = 50; // openings per write

const P256 = { name: 'ECDSA', namedCurve: 'P-256' };
const MAX_BODY = 16 * 1024;
const hex = (bytes) => Buffer.from(bytes).toString('hex');

// ─── The box's files ─────────────────────────────────────────────────────────
// box.json: settings, nothing secret. agent.key: the P-256 key of the box's
// agent on its node. beacon.key: the box's beacon share. Both keys are readable
// by the owner only, and neither is ever printed.

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

async function loadAgentKey(dir) {
  const jwk = await readJson(join(dir, 'agent.key'));
  const privateKey = await crypto.subtle.importKey('jwk', jwk, P256, false, ['sign']);
  const b64 = (s) => Buffer.from(s, 'base64url');
  return { privateKey, publicKey: new Uint8Array([4, ...b64(jwk.x), ...b64(jwk.y)]) };
}

const loadBeaconSecret = async (dir) => Uint8Array.from(Buffer.from((await readFile(join(dir, 'beacon.key'), 'utf8')).trim(), 'hex'));

async function connect(dir) {
  const settings = await readJson(join(dir, 'box.json'));
  const key = await loadAgentKey(dir);
  const ibc = await Ibc.connect(settings.node, { agent: addressOf(key.publicKey), root: p256Signer(key) });
  return { settings, ibc };
}

export async function init(dir, node, genesis_time = 1790000000, period = 60) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const pair = await crypto.subtle.generateKey(P256, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  await writeFile(join(dir, 'agent.key'), JSON.stringify(jwk) + '\n', { flag: 'wx', mode: 0o600 });
  await writeFile(join(dir, 'beacon.key'), hex(B.newBoxSecret()) + '\n', { flag: 'wx', mode: 0o600 });
  const settings = { node: node.replace(/\/$/, ''), beacon: { genesis_time: Number(genesis_time), period: Number(period) }, contracts: [] };
  await writeFile(join(dir, 'box.json'), JSON.stringify(settings, null, 2) + '\n', { flag: 'wx' });
  const { ibc } = await connect(dir);
  try {
    if (!(await ibc.exists())) await ibc.register();
    return { agent: ibc.agent, share: B.boxShareOf(await loadBeaconSecret(dir), settings.beacon), beacon: settings.beacon };
  } finally {
    ibc.close();
  }
}

/** Joins a ballot contract as a guest of its host, so the box can hand ballots in. */
export async function joinContract(dir, hostUrl, hostAgent, contract) {
  const { settings, ibc } = await connect(dir);
  try {
    const joined = new Promise((resolve, reject) => {
      const off = ibc.onEvent((e) => {
        if (e.action !== 'join_contract') return;
        off();
        if (e.error) reject(new Error(e.error));
        else resolve();
      });
    });
    await ibc.join(contract, hostUrl, hostAgent, { source: await ballotSource(), guest: true });
    await joined;
    if (!settings.contracts.includes(contract)) settings.contracts.push(contract);
    await writeFile(join(dir, 'box.json'), JSON.stringify(settings, null, 2) + '\n');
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
<p><strong>Prototype. Not for real votes.</strong></p>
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
export async function serve(dir, port = 2700, host = '127.0.0.1') {
  const { settings, ibc } = await connect(dir);
  const secret = await loadBeaconSecret(dir);
  // The share is bound to this box's own schedule: it is no use with any other.
  const share = B.boxShareOf(secret, settings.beacon);
  // Budgets a minute, over all senders: the box keeps no per-sender state.
  const LIMITS = { checks: 600, writes: 120 };
  let budget = { ...LIMITS };
  const refill = setInterval(() => (budget = { ...LIMITS }), 60_000);
  refill.unref();

  // A closed roll's root and a poll never change, so each is read once.
  const roots = new Map();
  const polls = new Map();
  async function rootOf(contract) {
    if (!roots.has(contract)) {
      const roll = await ibc.read(contract, 'get_roll');
      if (!roll.closed) return null;
      roots.set(contract, BigInt(roll.root));
    }
    return roots.get(contract);
  }
  async function pollOf(contract, id) {
    const key = `${contract}/${id}`;
    if (!polls.has(key)) polls.set(key, B.pollOf(id, await ibc.read(contract, 'get_poll', { poll_id: id })));
    return polls.get(key);
  }
  /** Whether this very ballot is on the ledger already (another box may have handed it in). */
  async function recorded(contract, ballot) {
    const [number, commitment] = await ibc.read(contract, 'ballot_of', { poll_id: ballot.poll_id, nullifier: ballot.nullifier.toString() });
    if (number === '0') return null;
    return commitment === B.toHex(ballot.commitment);
  }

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
    const known = (await readJson(join(dir, 'box.json'))).contracts;
    if (!known.includes(contract)) return no(404, 'this box does not serve that ballot');
    if (budget.checks-- <= 0) return no(429, 'this box is busy; try again in a minute, or use another box');

    // Everything the contract will check, checked here first.
    let poll, root;
    try {
      poll = await pollOf(contract, ballot.poll_id);
      root = await rootOf(contract);
    } catch {
      return no(404, 'this box does not know that poll');
    }
    if (root === null) return no(409, 'the roll is not closed yet');
    if (Date.now() / 1000 >= poll.closes_at) return no(409, 'The poll is closed');
    const to = B.sealedTo(ballot.sealed_choices);
    if (!to || to.round !== poll.timelock.round || to.hash !== poll.timelock.chain.hash) return no(400, 'this ballot is not sealed to the poll\'s round');
    const message = B.ballotMessage(ballot.commitment, ballot.sealed_choices);
    if (!(await B.verifyMembership(VERIFICATION_KEY, { root, nullifier: ballot.nullifier, points: ballot.points, message, scope: poll.scope }))) return no(400, 'Invalid proof');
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

  const server = createServer(async (req, res) => {
    const send = (status, type, text, extra = {}) => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', ...extra });
      res.end(text);
    };
    const json = (status, value) => send(status, 'application/json', JSON.stringify(value), { 'access-control-allow-origin': '*' });
    try {
      const path = new URL(req.url, 'http://box').pathname;
      if (req.method === 'OPTIONS') return send(204, 'text/plain', '', { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' });
      if (req.method === 'GET' && path === '/') return send(200, 'text/html; charset=utf-8', PAGE(), { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" });
      if (req.method === 'POST' && path === '/') {
        const code = new URLSearchParams(await body(req)).get('code') ?? '';
        const out = await handIn(code);
        const text = out.ok ? `Your ballot is in the box (${out.message}).` : `Not accepted: ${escapeHtml(out.message)}`;
        return send(out.status, 'text/html; charset=utf-8', PAGE(text), { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'" });
      }
      if (req.method === 'POST' && path === '/ballot') {
        let code = '';
        try {
          code = String(JSON.parse(await body(req)).code ?? '');
        } catch (err) {
          if (err.status) throw err;
        }
        const out = await handIn(code);
        return json(out.status, { ok: out.ok, message: out.message });
      }
      if (req.method === 'GET' && path === '/beacon/info') return json(200, { share, ...settings.beacon, scheme: B.BEACON_SCHEME, agent: ibc.agent });
      const round = path.match(/^\/beacon\/rounds\/([1-9][0-9]{0,15})$/);
      if (req.method === 'GET' && round) {
        const n = Number(round[1]);
        // The one rule that keeps ballots sealed: never sign a round before its time.
        if (B.roundTime(settings.beacon, n) > Date.now() / 1000) return json(425, { message: 'this round is not due yet' });
        return json(200, { round: n, part: B.signRoundShare(secret, n) });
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
    share,
    port: server.address().port,
    stop: async () => {
      clearInterval(refill);
      await new Promise((resolve) => server.close(resolve));
      ibc.close();
    },
  };
}

/** Opens a closed poll's ballots: collects the round from every box, decrypts, and hands the openings to the contract. */
export async function count(dir, contract, pollId, fetcher = fetch) {
  const { ibc } = await connect(dir);
  try {
    const poll = B.pollOf(Number(pollId), await ibc.read(contract, 'get_poll', { poll_id: Number(pollId) }));
    const signature = await B.fetchRoundSignature(poll.timelock, fetcher);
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
  } finally {
    ibc.close();
  }
}

// ─── Command line ────────────────────────────────────────────────────────────

if (import.meta.url === new URL(process.argv[1] ?? '', 'file:').href) {
  const [command, dir, ...rest] = process.argv.slice(2);
  if (command === 'init' && dir && rest[0]) {
    const made = await init(dir, ...rest);
    console.log(`box agent: ${made.agent}`);
    console.log(`beacon:    genesis_time ${made.beacon.genesis_time}, period ${made.beacon.period} s`);
    console.log(`share (public, give it to whoever opens a poll):\n${JSON.stringify(made.share)}`);
  } else if (command === 'join' && rest.length === 3) {
    await joinContract(dir, ...rest);
    console.log(`joined ${rest[2]} as a guest`);
  } else if (command === 'serve' && dir) {
    const box = await serve(dir, Number(rest[0] ?? 2700), process.env.BOX_HOST ?? '127.0.0.1');
    console.log(`ballot box ${box.agent} on port ${box.port}`);
  } else if (command === 'count' && rest.length === 2) {
    console.log(JSON.stringify(await count(dir, rest[0], rest[1]), null, 2));
    await B.shutdownProver();
  } else {
    console.error('usage: box.mjs init <dir> <node url> [genesis_time period] | join <dir> <host url> <host agent> <contract id> | serve <dir> [port] | count <dir> <contract id> <poll id>');
    process.exit(2);
  }
}
