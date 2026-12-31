// A box when things go wrong around it: a node that is away or hangs, a partner that is not itself, two
// ballots at once, a file that cannot be read. The real serve() of box.mjs, with an ibc node and a drand
// daemon of the test's own. node --test tools/ballot-box/box.council.test.mjs
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { connect as dial } from 'node:net';
import { mkdirSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API_VERSION, Ibc } from '@ouripoupko/ibc';
import * as B from '../../src/services/ballot/index.ts';
import { newTestBeacon } from '../../src/services/ballot/testBeacon.ts';
import { artifacts, verificationKey } from '../../src/services/ballot/testSupport.ts';
import { busy, check, joinContract, leave, serve, standIn } from './box.mjs';

const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (what, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (await what()) return true; return false; };
const cid = (n) => `0x${n.toString(16).padStart(64, '0')}`;
const ORG = `0x${'11'.repeat(20)}`;
const beacon = newTestBeacon({ genesis_time: now() - 100_000, period: 3 });
const { chain } = beacon;
const servers = [];
const listen = (answer) => new Promise((resolve) => {
  const s = createServer(answer);
  servers.push(s);
  s.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${s.address().port}`));
});
let roundsAsked = 0;
const drand = await listen((req, res) => {
  const last = B.firstRoundFrom(chain, Date.now() / 1000) - 1;
  const n = req.url.match(/public\/(\w+)$/)?.[1];
  if (n === 'latest') return res.end(JSON.stringify({ round: last }));
  if (n) { roundsAsked += 1; return res.end(JSON.stringify({ round: Number(n), signature: beacon.sign(Number(n)) })); }
  res.end(JSON.stringify({ public_key: chain.public_key, period: chain.period, genesis_time: chain.genesis_time, groupHash: chain.group_hash, schemeID: chain.schemeID, metadata: { beaconID: chain.beacon_id } }));
});
const quietly = console.error;
console.error = () => {};
after(async () => { console.error = quietly; for (const s of servers) { s.closeAllConnections(); s.close(); } await B.shutdownProver(); });

/** One vote on the test's node. `away`: every request about it fails; `hang`: takes that many ms, then fails. */
function vote(n, over = {}) {
  const closes = over.closes ?? now() + 3600;
  const ends = over.ends ?? closes + 86_400;
  return {
    id: cid(n), host: `http://host${n}.test`, subject: `issue${n}`, root: 5n, size: 3, ledger: [], writes: 0, failAfter: Infinity,
    record: {
      question: 'q', kind: 'quadratic', labels: ['a', 'b'], options: '2', credits: '9', min_roll: '3', closes_at: String(closes), opening_ends_at: String(ends),
      scope: String(B.pollScope(`issue${n}`, 1)), timelock: JSON.stringify({ chain, round: B.firstRoundFrom(chain, closes + 60), sources: ['http://x.test'], boxes: ['http://x.test'] }),
      cast: '0', counted: '0', spoiled: '0', totals: ['0', '0'],
    },
    ...over,
  };
}
function nodeWith(votes, join) {
  const heard = new Set();
  const of = async (c) => {
    const v = votes.find((x) => x.id === c);
    if (v.hang) await sleep(v.hang);
    if (v.away || v.hang) throw new Error('host: context deadline exceeded');
    return v;
  };
  return {
    url: 'http://node.test', agent: `0x${'9'.repeat(40)}`, exists: async () => true, close() {},
    onEvent: (fn) => { heard.add(fn); return () => heard.delete(fn); },
    join: (contract) => join(contract, (event) => { for (const fn of [...heard]) fn({ action: 'join_contract', reply: true, ...event }); }),
    async read(c, m, a) {
      if (m === 'organizer') return ORG;
      const v = await of(c);
      if (m === 'poll_count') return '1';
      if (m === 'get_poll') return v.record;
      if (m === 'subject') return v.subject;
      if (m === 'get_roll') return { root: String(v.root), size: String(v.size) };
      if (m === 'get_ballots') return v.ledger.slice(a.first - 1);
      if (m === 'ballot_of') { const i = v.ledger.findIndex((b) => b.nullifier === a.nullifier); return i < 0 ? ['0', '0x'] : [String(i + 1), v.ledger[i].commitment]; }
      throw new Error(m);
    },
    async write(c, m, a) {
      const v = await of(c);
      if (v.writes++ >= v.failAfter) throw new Error('the host did not answer');
      v.ledger.push({ nullifier: a.nullifier, commitment: a.commitment });
    },
  };
}
/** A box's folder, and Ibc.connect turned to the test's node. */
async function folder(votes, { peers = [], organizers = [], files = {}, join: onJoin, connect } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'box-'));
  const key = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  await writeFile(join(dir, 'agent.key'), JSON.stringify(await crypto.subtle.exportKey('jwk', key.privateKey)));
  await writeFile(join(dir, 'box.json'), JSON.stringify({ node: 'http://node.test', drand: { url: drand, hash: chain.hash }, organizers, peers, contracts: votes.map((v) => ({ id: v.id, host: v.host, agent: ORG })) }));
  for (const [name, value] of Object.entries(files)) await writeFile(join(dir, name), typeof value === 'string' ? value : JSON.stringify(value));
  const node = nodeWith(votes, onJoin);
  Ibc.connect = connect ?? (async () => node);
  return dir;
}
async function start(votes, { pool, files, handin, ...over } = {}, options = {}) {
  const dir = await folder(votes, { ...over, files: { ...files, ...(pool ? { 'pool.json': { ballots: pool, considered: {} } } : {}) } });
  const box = await serve(dir, 0, '127.0.0.1', { tickMs: 0, handin, fetcher: async () => new Response(JSON.stringify({ apiVersion: API_VERSION, minApiVersion: API_VERSION })), ...options });
  const url = `http://127.0.0.1:${box.port}`;
  return { ...box, dir, url, file: async (f) => JSON.parse(await readFile(join(dir, f), 'utf8')), health: async () => { const r = await fetch(`${url}/health`); return { status: r.status, ...(await r.json()) }; } };
}
/** A checked ballot as pool.json keeps it. */
function pooled(v, n) {
  const code = B.encodeBallotCode(v.id, { poll_id: 1, root: v.root, nullifier: BigInt(n), commitment: new Uint8Array(32).fill(n), sealed_choices: new TextEncoder().encode('x'), points: Array(8).fill(1n) });
  return { key: `${v.id}/1`, nullifier: String(n), code };
}
const post = async (url, body) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
const AFTER_LAST = { period: 3600, margin: 600, grace: 0, least: 3 };
const three = (v, from) => [0, 1, 2].map((i) => pooled(v, from + i));

test('one vote\'s node that is away does not keep another vote\'s ballots from the ledger (H2-1)', async () => {
  const host = 'http://same.test';
  const x = vote(1, { closes: now() + 7200, host, away: true });
  const y = vote(2, { closes: now() + 300, host });
  const z = vote(1, { closes: now() + 300 });
  const box = await start([{ ...x, ...z, id: x.id, host, away: true }, y], { handin: AFTER_LAST, pool: [...three(x, 1), ...three(y, 4)] });
  await box.tick();
  assert.equal(y.ledger.length, 3);
  assert.equal((await box.file('pool.json')).ballots.length, 3, 'the other vote\'s ballots wait');
  assert.equal((await box.health()).ledger, 'failing');
  await box.stop();
});

test('a node that hangs holds up its own votes only (H5-8)', async () => {
  const dead = Array.from({ length: 12 }, (_, i) => vote(100 + i, { host: 'http://dead.test', hang: 400 }));
  const live = vote(2, { closes: now() + 300 });
  const box = await start([...dead, live], { handin: AFTER_LAST, pool: [...three(dead[0], 1), ...three(live, 4)] });
  const ticking = box.tick();
  assert.ok(await until(() => live.ledger.length === 3, 1500), 'handed in while the other node hangs');
  assert.ok(await until(async () => (await fetch(`${box.url}/vote/${live.id}/1`)).status === 200, 1500), 'and read');
  await ticking;
  await box.stop();
});

test('ballots that cannot be written: /health says so before the close, and how many were let go after it (H5-9)', async () => {
  const v = vote(3, { closes: now() + 3, failAfter: 0 });
  const box = await start([v], { handin: AFTER_LAST, pool: three(v, 1) });
  await box.tick();
  const before = await box.health();
  assert.deepEqual([before.status, before.ok, before.ledger, before.count, before.dropped], [503, false, 'failing', 'ok', undefined]);
  await sleep(3200);
  await box.tick();
  const later = await box.health();
  assert.deepEqual([later.ok, later.ledger, later.dropped], [true, 'ok', 3]);
  assert.equal((await box.file('pool.json')).ballots.length, 0);
  await box.stop();
});

test('ballots another box handed in are not counted as let go', async () => {
  const v = vote(3, { closes: now() - 5 });
  v.ledger = three(v, 1).map((b, i) => ({ nullifier: b.nullifier, commitment: B.toHex(new Uint8Array(32).fill(i + 1)) }));
  const box = await start([v], { pool: three(v, 1) });
  await box.tick();
  assert.equal((await box.health()).dropped, undefined);
  await box.stop();
});

test('a group cut short is finished at the next look, before the last collection too (H2-4)', async () => {
  const v = vote(4, { closes: now() + 7200, failAfter: 1 });
  const box = await start([v], { pool: three(v, 7) });
  await box.tick();
  assert.equal(v.ledger.length, 1);
  assert.equal((await box.file('pool.json')).ballots.filter((b) => b.begun).length, 2, 'also after a restart');
  v.failAfter = Infinity;
  await box.tick();
  assert.equal(v.ledger.length, 3);
  await box.stop();
});

test('a join that fails, and one that never ends, leave the box running (H5-1)', async () => {
  const organizer = await listen((req, res) => res.end(JSON.stringify(ORG)));
  let throws = true;
  const box = await start([], { organizers: [{ agent: ORG, node: organizer }], join: async () => { if (throws) throw new Error('context deadline exceeded'); return '0x1'; } }, { joinMs: 200 });
  const ask = () => post(`${box.url}/serve`, { contract: cid(7), server: organizer, agent: ORG });
  assert.equal((await ask()).status, 502);
  await sleep(400); // an unhandled rejection would end this test's process here
  throws = false;
  assert.equal((await ask()).status, 502);
  assert.equal((await box.health()).ok, true);
  await box.stop();
});

test('a vote the node has already joined is served; another vote\'s join is not taken for it (H5-7)', async () => {
  const organizer = await listen((req, res) => res.end(JSON.stringify(ORG)));
  const box = await start([], { organizers: [{ agent: ORG, node: organizer }], join: async (contract, emit) => {
    if (contract === cid(7)) return null;
    setTimeout(() => emit({ contract: cid(99) }), 20);
    return '0x1';
  } }, { joinMs: 300 });
  assert.equal((await post(`${box.url}/serve`, { contract: cid(7), server: organizer, agent: ORG })).message, 'serving');
  assert.equal((await post(`${box.url}/serve`, { contract: cid(8), server: organizer, agent: ORG })).status, 502);
  assert.deepEqual((await box.file('box.json')).contracts.map((c) => c.id), [cid(7)]);
  await box.stop();
});

test('the keeper\'s join and an organizer\'s request at the same time: both votes are kept (H5-6)', async () => {
  const organizer = await listen((req, res) => res.end(JSON.stringify(ORG)));
  for (let i = 0; i < 5; i++) {
    let done;
    const box = await start([], { organizers: [{ agent: ORG, node: organizer }], join: async (contract, emit) => {
      if (contract === cid(7)) done = () => emit({ contract });
      else setTimeout(() => { emit({ contract }); done(); }, 10);
      return '0x1';
    } });
    const byHand = joinContract(box.dir, organizer, ORG, cid(7));
    await until(() => done);
    assert.equal((await post(`${box.url}/serve`, { contract: cid(8), server: organizer, agent: ORG })).message, 'serving');
    await byHand;
    assert.deepEqual((await box.file('box.json')).contracts.map((c) => c.id).sort(), [cid(7), cid(8)]);
    assert.deepEqual((await readdir(box.dir)).filter((f) => /lock|new/.test(f)), []);
    await box.stop();
  }
});

test('eight ballots at once are all taken and all on disk (H5-2)', async () => {
  const ids = Array.from({ length: 8 }, () => B.voterIdentityFromKey(B.newVoterSecret()));
  const roll = B.rollOf(ids.map((i) => B.commitmentOf(i)));
  const v = vote(5, { root: roll.root, size: 8, closes: now() + 7200 });
  const poll = B.pollOf(1, v.record);
  // Proofs checked at once before any other each start worker threads that nothing ends: one check first.
  await B.verifyMembership(verificationKey, { root: 1n, nullifier: 1n, points: Array(8).fill(1n), message: 1n, scope: 1n });
  const codes = [];
  for (const identity of ids) codes.push(B.encodeBallotCode(v.id, (await B.makeBallot({ identity, roll, poll, choices: [1n, 0n], artifacts, rules: { trustedBeacons: [chain.hash], margin: 0, openingWindow: 1 }, singleThread: true })).ballot));
  for (let i = 0; i < 5; i++) {
    const box = await start([v], { handin: { ...AFTER_LAST, grace: 60 } });
    await box.tick();
    const said = await Promise.all(codes.map((code) => post(`${box.url}/ballot`, { code })));
    assert.deepEqual(said.map((s) => s.message), Array(8).fill('held'));
    assert.equal((await box.file('pool.json')).ballots.length, 8);
    await box.stop();
  }
});

test('a file the box cannot read is put aside, and the box starts and says so (H5-2)', async () => {
  const v = vote(6);
  const box = await start([v], { files: { 'pool.json': '{"ballots":[],"considered":{}}\n}}', 'held.json': '{}' } });
  const health = await box.health();
  assert.equal(health.ok, true);
  assert.deepEqual(health.set_aside, ['held.json', 'pool.json']);
  const kept = (await readdir(box.dir)).find((f) => f.startsWith('pool.json.unreadable-'));
  assert.match(await readFile(join(box.dir, kept), 'utf8'), /\}\}$/);
  await box.stop();
});

/** A sealed ballot with its ticket, from the first of three voters of `v`. */
async function sealedFrom(v, ids, roll, to) {
  const poll = B.pollOf(1, v.record);
  const sealed = { box: B.sealForBox(v.id, 1, to, B.newHandinKey().publicKey, 'gloki-ballot-2.x') };
  return (await B.ticketsFor(sealed, (message) => B.proveMembership({ identity: ids[0], roll, message, scope: B.ticketScope(poll.scope), artifacts, singleThread: true }))).box;
}

test('a web page at the partner\'s address does not make a box let go of a sealed ballot (H2-2)', async () => {
  let box2 = false;
  let asked = 0;
  const partner = await listen(async (req, res) => {
    for await (const _ of req);
    if (req.url === '/sealed') asked += 1;
    res.end(box2 && req.url === '/sealed' ? JSON.stringify({ ok: true, message: 'taken', taken: 1, again: [] }) : '<h1>Back soon</h1>');
  });
  const ids = [1, 2, 3].map(() => B.voterIdentityFromKey(B.newVoterSecret()));
  const roll = B.rollOf(ids.map((i) => B.commitmentOf(i)));
  const v = vote(8, { closes: now() + 500, root: roll.root });
  const box = await start([v], { peers: [partner], handin: AFTER_LAST });
  await box.tick();
  assert.equal((await post(`${box.url}/pass`, await sealedFrom(v, ids, roll, partner))).message, 'held');
  assert.ok(await until(() => asked > 0));
  await sleep(300);
  assert.equal((await box.file('held.json')).length, 1);
  assert.equal((await box.health()).pair, 'waiting');
  box2 = true;
  await box.tick();
  assert.equal((await box.file('held.json')).length, 0);
  assert.equal((await box.health()).pair, 'ok');
  await box.stop();
});

test('a stranger\'s junk does not use up the partner\'s room (H5-4)', async () => {
  const ids = [1, 2, 3].map(() => B.voterIdentityFromKey(B.newVoterSecret()));
  const roll = B.rollOf(ids.map((i) => B.commitmentOf(i)));
  const v = vote(9, { closes: now() + 500, root: roll.root });
  const opener = await start([v], { handin: AFTER_LAST });
  const carrier = await start([v], { handin: AFTER_LAST, peers: [opener.url] });
  const settings = await opener.file('box.json');
  await writeFile(join(opener.dir, 'box.json'), JSON.stringify({ ...settings, peers: [carrier.url] }));
  await opener.tick();
  await carrier.tick();
  const junk = { sealed: [B.sealForBox(v.id, 1, opener.url, B.newHandinKey().publicKey, 'junk')] };
  const said = [];
  for (let i = 0; i < 200; i++) said.push((await fetch(`${opener.url}/sealed`, { method: 'POST', headers: { 'x-ballot-box-pass': `${now()}.${'A'.repeat(86)}` }, body: JSON.stringify(junk) })).status);
  assert.equal(said[0], 200, 'a box of an earlier version, which signs nothing, is still heard');
  assert.equal(said.at(-1), 429);
  assert.equal((await post(`${carrier.url}/pass`, await sealedFrom(v, ids, roll, opener.url))).message, 'held');
  assert.ok(await until(async () => (await carrier.file('held.json')).length === 0), 'the partner took it');
  assert.equal((await carrier.health()).pair, 'ok');
  await carrier.stop();
  await opener.stop();
});

test('an old vote on a node that is gone: the box is healthy and not busy (H5-5)', async () => {
  const old = vote(10, { closes: now() - 200, ends: now() + 2 });
  const box = await start([old], {}, { overLookMs: 0 });
  await box.tick();
  assert.deepEqual((await box.file('ends.json'))[old.id], { until: Number(old.record.opening_ends_at), polls: 1 });
  old.away = true;
  await box.tick();
  assert.equal((await box.health()).count, 'failing', 'while it can still be counted, a node that is away matters');
  assert.equal((await busy(box.dir)).length, 1);
  await assert.rejects(leave(box.dir, old.id), /open or being counted/);
  await sleep(2200);
  await box.tick();
  assert.equal((await box.health()).ok, true);
  assert.deepEqual(await busy(box.dir), []);
  await leave(box.dir, old.id);
  assert.deepEqual((await box.file('box.json')).contracts, []);
  await box.stop();
});

test('busy without the node: the box\'s own note answers, and with none it cannot tell (H6-1)', async () => {
  const refused = async () => { throw new Error('the node speaks API version 9; this client speaks 3'); };
  const v = vote(11);
  const note = (end) => ({ files: { 'ends.json': { [v.id]: { until: end, polls: 1 } } }, connect: refused });
  assert.deepEqual(await busy(await folder([v], note(now() - 10))), []);
  assert.equal((await busy(await folder([v], note(now() + 1000)))).length, 1);
  await assert.rejects(busy(await folder([v], { connect: refused })), /box\.mjs leave/);
  // A running vote wins over one that cannot be told.
  assert.deepEqual((await busy(await folder([vote(12, { away: true }), v]))).map((o) => o.contract), [v.id]);
});

test('an odd request does not end the program that says why the box is off (H5-3)', async () => {
  const server = await standIn(0, '127.0.0.1', 'its ibc node does not answer it');
  const { port } = server.address();
  const answer = await new Promise((resolve) => { let said = ''; dial(port, '127.0.0.1').on('data', (d) => (said += d)).on('close', () => resolve(said)).end('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'); });
  assert.match(answer, /^HTTP\/1\.1 503/);
  assert.equal((await (await fetch(`http://127.0.0.1:${port}/health?x=1`)).json()).start, 'failed');
  server.closeAllConnections();
  server.close();
});

test('old rounds have a budget; a round a vote here needs does not (H5-11)', async () => {
  const v = vote(13, { closes: now() - 100 });
  const box = await start([v]);
  await box.tick();
  const last = B.firstRoundFrom(chain, now()) - 1;
  const ask = async (n) => (await fetch(`${box.url}/${chain.hash}/public/${n}`)).status;
  const said = [];
  for (let i = 0; i < 70; i++) said.push(await ask(last - 1000 - i));
  assert.deepEqual([said[0], said.at(-1)], [200, 429]);
  assert.equal(await ask(last - 1000), 200, 'one the box holds costs nothing');
  roundsAsked = 0;
  const needed = JSON.parse(v.record.timelock).round;
  assert.deepEqual([...new Set(await Promise.all(Array.from({ length: 20 }, () => ask(needed))))], [200]);
  assert.ok(roundsAsked <= 1, 'many devices at once are one request to the daemon');
  await box.stop();
});

test('check: a partner that answers anything at all is no reason not to start (S3-3)', async () => {
  const dir = await folder([], { peers: ['http://partner.test'] });
  const found = await check(dir, { fetcher: async (url) => (String(url).includes('node_info') ? new Response(JSON.stringify({ apiVersion: API_VERSION, minApiVersion: API_VERSION })) : new Response('bad gateway', { status: 502 })) });
  assert.equal(found.find((f) => f.what.startsWith('partner')).level, 'warn');
});

test('a box.json that lost a list (a slip in an editor) does not end a running box, and /health says so', async () => {
  const v = vote(20);
  const box = await start([v]);
  const good = await readFile(join(box.dir, 'box.json'), 'utf8');
  for (const list of ['contracts', 'organizers']) {
    await writeFile(join(box.dir, 'box.json'), JSON.stringify({ ...JSON.parse(good), [list]: undefined }));
    await box.tick(); // a rejection here is an unhandled one in a box that serves
    const h = await box.health();
    assert.deepEqual([h.status, h.count, h.serving], [503, 'failing', 1]);
    await assert.rejects(serve(box.dir, 0, '127.0.0.1', { tickMs: 0 }), (err) => err.stage === 'settings');
    await assert.rejects(busy(box.dir), /has no list/);
  }
  await writeFile(join(box.dir, 'box.json'), good);
  await box.tick();
  assert.equal((await box.health()).ok, true);
  await box.stop();
});

test('check and busy write nothing in the box\'s folder', async () => {
  const dir = await folder([vote(21)]); // no handin.key, as in a folder from before hand-in keys
  const before = await readdir(dir);
  const found = await check(dir, { fetcher: async () => new Response(JSON.stringify({ apiVersion: API_VERSION, minApiVersion: API_VERSION })) });
  assert.equal(found.find((f) => f.what === 'settings').level, 'ok');
  assert.equal((await busy(dir)).length, 1);
  assert.deepEqual(await readdir(dir), before);
});

test('ballots that are on the ledger while the disk was full: well again once there is room', async () => {
  const v = vote(22, { closes: now() + 300 });
  const box = await start([v], { handin: AFTER_LAST, pool: three(v, 1) });
  const blocked = join(box.dir, 'pool.json.new');
  Object.defineProperty(v, 'failAfter', { get: () => { mkdirSync(blocked, { recursive: true }); return Infinity; } });
  await box.tick();
  assert.equal(v.ledger.length, 3);
  assert.equal((await box.health()).ledger, 'failing');
  await rm(blocked, { recursive: true });
  await box.tick();
  assert.equal((await box.health()).ledger, 'ok');
  assert.equal((await box.file('pool.json')).ballots.length, 0);
  await box.stop();
});

test('ballots an earlier version left for a vote this box no longer carries are let go, once', async () => {
  const gone = vote(23, { away: true });
  const box = await start([], { pool: three(gone, 1) });
  await box.tick();
  const h = await box.health();
  assert.deepEqual([h.ok, h.ledger, h.dropped], [true, 'ok', 3]);
  assert.equal((await box.file('pool.json')).ballots.length, 0);
  await box.stop();
});

test('a node that takes a question and never answers: /health still says what is wrong', async () => {
  const dir = await folder([vote(24)]);
  const real = await Ibc.connect();
  Ibc.connect = async () => ({ ...real, exists: () => new Promise(() => {}) });
  const box = await serve(dir, 0, '127.0.0.1', { tickMs: 0, fetcher: async () => new Response('{}') });
  const res = await fetch(`http://127.0.0.1:${box.port}/health`, { signal: AbortSignal.timeout(15_000) });
  assert.deepEqual([res.status, (await res.json()).node], [503, 'unreachable']);
  await box.stop();
});

test('a sealed ballot held on disk without its ticket (a box stopped between the two files) is not held twice', async () => {
  const ids = [1, 2, 3].map(() => B.voterIdentityFromKey(B.newVoterSecret()));
  const roll = B.rollOf(ids.map((i) => B.commitmentOf(i)));
  const v = vote(25, { closes: now() + 7200, root: roll.root });
  const to = 'http://partner.test';
  const passed = await sealedFrom(v, ids, roll, to);
  const box = await start([v], { peers: [to], files: { 'held.json': [{ contract: v.id, poll_id: 1, to, sealed: passed.sealed, due: now() + 3600, closes_at: now() + 7200 }] } });
  await box.tick();
  assert.equal((await post(`${box.url}/pass`, passed)).message, 'held');
  assert.equal((await box.file('held.json')).length, 1);
  assert.equal(Object.keys(await box.file('tickets.json')).length, 1);
  await box.stop();
});

test('writes that all fail: /health goes on saying so once this minute\'s writes are used up', async () => {
  for (const handin of [AFTER_LAST, undefined]) { // after the last collection, and a group that was begun before it
    const v = vote(26, { closes: now() + (handin ? 300 : 7200), failAfter: 0 });
    const box = await start([v], { handin, pool: Array.from({ length: 50 }, (_, i) => pooled(v, i + 1)) });
    for (let i = 0; i < 4; i++) {
      await box.tick();
      assert.equal((await box.health()).ledger, 'failing', `round ${i + 1}, ${v.writes} writes tried`);
    }
    await box.stop();
  }
});

test('after the close a box says how many voters it carried a sealed ballot for, once each, and keeps it over a restart (release test R2-T2-1)', async () => {
  const ids = [1, 2, 3].map(() => B.voterIdentityFromKey(B.newVoterSecret()));
  const roll = B.rollOf(ids.map((i) => B.commitmentOf(i)));
  const closes = now() + 20;
  const v = vote(27, { closes, root: roll.root });
  // The partner is away until after the close: what this box carries for it never goes in.
  const to = 'http://partner.test';
  const box = await start([v], { peers: [to], handin: AFTER_LAST });
  await box.tick();
  const passed = await sealedFrom(v, ids, roll, to);
  assert.equal((await post(`${box.url}/pass`, passed)).message, 'held');
  assert.equal((await post(`${box.url}/pass`, passed)).message, 'held', 'the same text again');
  const before = await fetch(`${box.url}/carried/${v.id}/1`);
  assert.equal(before.status, 425, 'nothing is said before the close');
  await sleep(Math.max(0, (closes - now() + 1) * 1000));
  await box.tick();
  assert.deepEqual(await (await fetch(`${box.url}/carried/${v.id}/1`)).json(), { voters: 1 });
  assert.equal((await fetch(`${box.url}/carried/${cid(999)}/1`)).status, 404);
  await box.stop();
  const again = await serve(box.dir, 0, '127.0.0.1', { tickMs: 0, handin: AFTER_LAST, fetcher: async () => new Response(JSON.stringify({ apiVersion: API_VERSION, minApiVersion: API_VERSION })) });
  assert.deepEqual(await (await fetch(`http://127.0.0.1:${again.port}/carried/${v.id}/1`)).json(), { voters: 1 });
  await again.stop();
});
