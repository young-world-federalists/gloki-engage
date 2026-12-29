// The whole secret ballot through two ballot boxes, on a real node: voters
// enrol in their own name, send ballot codes to the boxes over HTTP (one by the
// paste-in page), and after the close the boxes count on their own.
//
// The boxes need a drand daemon each. Two ways to run this:
//
//   node tools/ibc-check/ballot-box.mjs
//       with a stand-in for the daemons, made here: one key, drand's HTTP form.
//   DRAND_URLS=http://127.0.0.1:8081,http://127.0.0.1:8082 node tools/ibc-check/ballot-box.mjs
//       with two real drand daemons that have finished their key ceremony
//       (tools/ballot-box/README.md says how to start them).
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { API_VERSION } from '@ouripoupko/ibc';
import { agent, ok, refused, eq, finish, NODE } from './lib.mjs';
import { ARTIFACTS, CONTRACT, ballotSource } from '../ballot-box/source.mjs';
import * as box from '../ballot-box/box.mjs';
import * as B from '../../src/services/ballot/index.ts';
import { newTestBeacon } from '../../src/services/ballot/testBeacon.ts';

const now = () => Math.floor(Date.now() / 1000);
const tmp = await mkdtemp(join(tmpdir(), 'ballot-box-'));
const MARGIN = 5; // a real poll keeps the device's default margin, 60 s

// ─── The drand daemons, or their stand-in ────────────────────────────────────
let drandUrls = (process.env.DRAND_URLS ?? '').split(',').map((u) => u.trim()).filter(Boolean);
const real = drandUrls.length > 0;
let standIn = null;
if (!real) {
  const beacon = newTestBeacon({ genesis_time: now() - 60, period: 3 });
  const { chain } = beacon;
  const info = { public_key: chain.public_key, period: chain.period, genesis_time: chain.genesis_time, hash: chain.hash, groupHash: chain.group_hash, schemeID: chain.schemeID, metadata: { beaconID: chain.beacon_id } };
  standIn = createServer((req, res) => {
    const send = (status, value) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(value)); };
    const latest = Math.floor((Date.now() / 1000 - chain.genesis_time) / chain.period) + 1;
    if (req.url === '/chains') return send(200, [chain.hash]);
    if (req.url === `/${chain.hash}/info`) return send(200, info);
    if (req.url === `/${chain.hash}/public/latest`) return send(200, beacon.roundReply(latest));
    const round = req.url.match(new RegExp(`^/${chain.hash}/public/([1-9][0-9]*)$`));
    // Like drand: a round that is not out yet is not found.
    if (round) return Number(round[1]) <= latest ? send(200, beacon.roundReply(Number(round[1]))) : send(404, {});
    return send(404, {});
  });
  await new Promise((resolve) => standIn.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${standIn.address().port}`;
  drandUrls = [url, url];
}
console.log(`Ballot boxes (${real ? 'two real drand daemons' : 'a stand-in for the drand daemons'})`);
if (drandUrls.length < 2) throw new Error('DRAND_URLS needs two addresses, one per box');

const source = await ballotSource();
// A ballot is public on its organizer's node, as the app deploys it: a box reads it there before it joins.
const deploy = async (who, title) => {
  const compiled = await who.compile(source, CONTRACT);
  const made = await who.deploy({ name: CONTRACT, ...compiled, constructor: { title_: title, subject_: 'check' }, source });
  await who.setPublic(made, true);
  return made;
};
const org = await agent();
const id = await deploy(org, 'Boxes');
const voters = [await agent(), await agent(), await agent(), await agent()];
for (const v of voters) {
  const done = new Promise((resolve) => { const off = v.onEvent((e) => { if (e.action === 'join_contract') { off(); resolve(); } }); });
  await v.join(id, org.url, org.agent, { source, guest: true });
  await done;
}

// /health is open to anyone. Its names are a closed list on purpose: a new field is added here only
// after looking at whether it tells anything about a voter or a ballot.
const HEALTH_ALWAYS = ['agent', 'beacon', 'chain', 'client', 'client_api', 'count', 'node', 'ok', 'serving', 'started_at', 'version'];
// `ledger` ("ok" or "failing"), `dropped` (a count of ballots let go) and `set_aside` (file names) are about the box itself.
const HEALTH_SOMETIMES = ['dropped', 'ledger', 'pair', 'peers', 'set_aside', 'update'];
/** Names /health should not have, and anything of a voter's found in what it says. */
const saysNothingOfVoters = (health, theirs) => {
  const text = JSON.stringify(health).toLowerCase();
  return [...Object.keys(health).filter((k) => !HEALTH_ALWAYS.includes(k) && !HEALTH_SOMETIMES.includes(k)), ...theirs.filter((v) => text.includes(String(v).toLowerCase()))];
};
const secrets = () => voters.map((v) => v.agent);

console.log('-- two boxes, each with its own agent, next to its own drand daemon');
const dirs = [join(tmp, 'eston'), join(tmp, 'ouri')];
const made = [];
for (const [i, dir] of dirs.entries()) made.push(await ok(`init ${dir.split('/').pop()}`, async () => (await box.init(dir, NODE, drandUrls[i])).agent));
await ok('the first steward joins the ballot by hand', () => box.joinContract(dirs[0], org.url, org.agent, id));
await ok('the second lets this organizer\'s ballots be served on request', () => box.allow(dirs[1], org.agent, org.url));
await refused('an organizer is allowed only together with their node', 'name the organizer', () => box.allow(dirs[1], org.agent));
// tickMs 0: the boxes count when this script tells them to, so the steps below stay in order.
const running = [await box.serve(dirs[0], 0, '127.0.0.1', { tickMs: 0 }), await box.serve(dirs[1], 0, '127.0.0.1', { tickMs: 0 })];
const urls = running.map((r) => `http://127.0.0.1:${r.port}`);
const post = async (url, path, value) => { const res = await fetch(`${url}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) }); return { status: res.status, ...(await res.json()) }; };
await ok('the organizer\'s app asks the second box to serve the ballot; it joins', async () => eq(await post(urls[1], 'serve', { contract: id, server: org.url, agent: org.agent }), { status: 200, ok: true, message: 'serving' }));
await ok('asking again changes nothing', async () => eq((await post(urls[1], 'serve', { contract: id, server: org.url, agent: org.agent })).message, 'already serving'));
const mallory = await agent();
const hers = await deploy(mallory, 'Not allowed');
await ok('a box does not serve an organizer its steward did not allow', async () => eq((await post(urls[1], 'serve', { contract: hers, server: mallory.url, agent: mallory.agent })).status, 403));
await ok('nor a ballot passed off under an allowed organizer\'s name', async () => { const r = await post(urls[1], 'serve', { contract: hers, server: org.url, agent: org.agent }); eq(r.ok, false); return r; });
await ok('nor an allowed organizer said to be on another node: the box does not even go there', async () => eq((await post(urls[1], 'serve', { contract: hers, server: 'http://127.0.0.1:9', agent: org.agent })).status, 403));
await ok('after all that the box still holds one ballot and no more', async () => eq((await (await fetch(`${urls[1]}/health`)).json()).serving, 1));
await ok('both boxes report they are healthy, and say nothing secret', async () => {
  for (const [i, url] of urls.entries()) {
    const h = await (await fetch(`${url}/health`)).json();
    eq([h.ok, h.node, h.beacon, h.count, h.serving, h.agent], [true, 'ok', 'ok', 'ok', 1, made[i]]);
    eq(saysNothingOfVoters(h, secrets()), []);
    eq(Object.keys(h).filter((k) => HEALTH_ALWAYS.includes(k)).sort(), HEALTH_ALWAYS);
    eq(h.ledger ?? 'ok', 'ok');
    eq([h.version, h.client_api, h.client, h.chain], [box.BOX_VERSION, API_VERSION, 'ok', running[i].chain.hash]);
    eq(Number.isInteger(h.started_at) && h.started_at <= now() && h.started_at > now() - 3600, true, 'started_at is when the box started');
  }
});
const chain = await ok('a box describes its chain as drand does, and the hash is the one the values make', async () => {
  const info = await (await fetch(`${urls[0]}/${running[0].chain.hash}/info`)).json();
  const c = B.beaconChainOf({ public_key: info.public_key, period: info.period, genesis_time: info.genesis_time, group_hash: info.groupHash, beacon_id: info.metadata.beaconID, schemeID: info.schemeID });
  eq(c.hash, running[0].chain.hash);
  eq(c.hash, running[1].chain.hash, 'both boxes are on one chain');
  return c;
});

console.log('-- roll and poll');
// Each voter's identity is the one for their group (a community); the organizer writes their keys on the roll,
// and the first poll closes it.
const GROUP = '0x' + 'c0'.repeat(32);
const keysOf = (list) => ({ key_xs: list.map((i) => B.keyValues(i).key_x), key_ys: list.map((i) => B.keyValues(i).key_y) });
const identities = voters.map(() => B.voterIdentityFor(B.newVoterSecret(), GROUP));
await org.write(id, 'add_voters', keysOf(identities));
const until = (t) => new Promise((r) => setTimeout(r, Math.max(0, t - Date.now() / 1000) * 1000));
const closes = now() + Number(process.env.BALLOT_OPEN_SECONDS ?? 110);
const timelock = { chain, round: B.firstRoundFrom(chain, closes + MARGIN), sources: urls, boxes: urls };
// What the voters' devices were told to accept: this chain and no other.
const rules = { trustedBeacons: [chain.hash], margin: MARGIN };
const pollId = Number(await ok('poll opens, sealed to the first round after its close', () => org.write(id, 'open_poll', { question: 'Adopt?', kind: 'approval', labels: ['yes', 'no'], credits: 0, min_roll: 3, times: [closes, closes + 7200], timelock: JSON.stringify(timelock) })));
const poll = B.pollOf(pollId, await voters[0].read(id, 'get_poll', { poll_id: pollId }));
const rollNow = async () => B.rollOf((await voters[0].read(id, 'get_roll_commitments')).map(BigInt));
const roll = await rollNow();
await ok('a device refuses a poll that an organizer made unsafe', async () => {
  const mine = newTestBeacon({ genesis_time: chain.genesis_time, period: chain.period }).chain;
  const unsafe = {
    'a round before the close': { ...timelock, round: timelock.round - 5 },
    'the organizer\'s own key under the boxes\' hash': { ...timelock, chain: { ...chain, public_key: mine.public_key } },
    'a later schedule, so the round is already signed': { ...timelock, chain: { ...chain, genesis_time: chain.genesis_time + 3600 } },
    'a chain of the organizer\'s own': { ...timelock, chain: mine },
  };
  for (const [what, bad] of Object.entries(unsafe)) {
    try { B.assertSafeToSeal(bad, poll.closes_at, poll.opening_ends_at, rules); } catch (e) { eq(e.code, 'unsafe-timelock', what); continue; }
    throw new Error(`accepted: ${what}`);
  }
  B.assertSafeToSeal(poll.timelock, poll.closes_at, poll.opening_ends_at, rules);
});

console.log('-- voting');
const makeFor = (i, choices, r = roll) => B.makeBallot({ identity: identities[i], roll: r, poll, choices, artifacts: ARTIFACTS, rules, singleThread: true });
const ballots = [];
for (const [i, choices] of [[1n, 0n], [1n, 1n], [0n, 1n], [1n, 0n]].entries()) ballots.push(await makeFor(i, choices));
const codes = ballots.map((b) => B.encodeBallotCode(id, b.ballot));
// The first box joined by hand before the poll existed, and has not looked since.
await ok('a box that has not read a vote\'s poll and roll yet takes no ballot, and asks its node nothing when one comes', async () => {
  const before = running[0].reads();
  eq((await B.submitBallotCode([urls[0]], codes[0]))[0], { url: urls[0], ok: false, message: 'this box is not ready for that vote yet; try again in a minute', status: 429 });
  eq(running[0].reads(), before);
});
for (const r of running) await r.tick();
await ok('voter 1 sends the code to both boxes: it is recorded once, and both say so', async () => {
  const answers = await B.submitBallotCode(urls, codes[0]);
  eq(answers.map((a) => a.ok), [true, true]);
  // Which box's hand-in the ledger took does not matter: the other finds it there.
  eq(answers.every((a) => a.message === 'recorded' || a.message === 'already recorded'), true);
});
await ok('voter 2 pastes the code into a box\'s page (no script, works in Tor Browser)', async () => {
  const page = await (await fetch(urls[1])).text();
  if (/<script/i.test(page)) throw new Error('the page has a script');
  const res = await fetch(urls[1], { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: codes[1].replace(/(.{60})/g, '$1\n') }) });
  const text = await res.text();
  if (!text.includes('Your ballot is in the box')) throw new Error(text.slice(0, 200));
});
await ok('voter 3 uses one box only', async () => eq((await B.submitBallotCode([urls[0]], codes[2]))[0].ok, true));
await ok('voter 4 votes through the other box', async () => eq((await B.submitBallotCode([urls[1]], codes[3]))[0], { url: urls[1], ok: true, message: 'recorded', status: 200 }));
await ok('a box answers for a ballot it has seen on the ledger without asking the node again', async () => eq((await B.submitBallotCode([urls[1]], codes[3]))[0].message, 'already recorded'));
await ok('a second, different ballot from voter 1 is refused by the box', async () => {
  const again = await makeFor(0, [0n, 0n]);
  const [a] = await B.submitBallotCode([urls[1]], B.encodeBallotCode(id, again.ballot));
  eq(a.ok, false);
  return a.message;
});
await ok('a box checks the proof itself: a changed ballot never reaches the node', async () => {
  const forged = { ...ballots[2].ballot, sealed_choices: ballots[1].ballot.sealed_choices };
  const [a] = await B.submitBallotCode([urls[0]], B.encodeBallotCode(id, forged));
  eq([a.ok, a.message], [false, 'Invalid proof']);
  const [b] = await B.submitBallotCode([urls[0]], B.encodeBallotCode(id, { ...ballots[2].ballot, root: 12345n }));
  eq([b.ok, b.message], [false, 'Unknown roll']);
});
await ok('a damaged code and a code for another contract are refused', async () => {
  eq((await B.submitBallotCode([urls[0]], codes[0].slice(0, -9)))[0].ok, false);
  const [a] = await B.submitBallotCode([urls[0]], B.encodeBallotCode('0x' + '11'.repeat(32), ballots[0].ballot));
  eq(a, { url: urls[0], ok: false, message: 'this box does not serve that ballot', status: 404 });
});
await ok('the ledger names the boxes, not the voters: every voter finds a receipt', async () => {
  for (const [i, b] of ballots.entries()) eq((await voters[i].read(id, 'ballot_of', { poll_id: pollId, nullifier: b.receipt.nullifier.toString() }))[1], B.toHex(b.ballot.commitment));
  eq((await voters[0].read(id, 'get_poll', { poll_id: pollId })).cast, '4');
});
await ok('before the close a box does not give out the round', async () => eq((await fetch(`${urls[0]}/${chain.hash}/public/${timelock.round}`)).status, 425));
await refused('so nobody can collect the round early', 'not due yet', () => B.fetchRoundSignature(timelock));
await ok('a box counting before the close opens nothing', async () => { await running[0].tick(); eq((await voters[0].read(id, 'get_poll', { poll_id: pollId })).counted, '0'); });
await ok('a box serves no chain but its own', async () => eq((await fetch(`${urls[0]}/${B.DRAND_QUICKNET.hash}/public/1000`)).status, 404));

const wait = Math.max(0, B.opensAt(poll) - now() + 3);
console.log(`-- the close (waiting ${wait} s)`);
await new Promise((r) => setTimeout(r, wait * 1000));
await ok('a box refuses a ballot after the close', async () => eq((await B.submitBallotCode([urls[0]], codes[0]))[0].message, 'The poll is closed'));
await ok('the round is out: a box passes it on, checked', async () => {
  const { round, signature } = await (await fetch(`${urls[1]}/${chain.hash}/public/${timelock.round}`)).json();
  eq([round, B.checkRoundSignature(chain, timelock.round, signature)], [timelock.round, true]);
});
await ok('a box counts on its own: decrypts, and hands the openings to the contract', async () => {
  await running[0].tick();
  const p = await voters[0].read(id, 'get_poll', { poll_id: pollId });
  eq([p.totals, p.cast, p.counted, p.spoiled], [['3', '2'], '4', '4', '0']);
  return p.totals;
});
await ok('the other box finds nothing left to open', async () => {
  await running[1].tick();
  eq((await (await fetch(`${urls[1]}/health`)).json()).count, 'ok');
  const result = await box.count(dirs[1], id, pollId);
  eq([result.opened, result.totals, result.counted], [0, ['3', '2'], '4']);
});
await ok('each box noted how many ballots the ledger held at the close', async () => {
  for (const url of urls) eq((await (await fetch(`${url}/closings/${id}/${pollId}`)).json()).cast_at_close, 4);
});
await ok('with one box down the round still comes from the other', async () => {
  await running[0].stop();
  eq(B.checkRoundSignature(chain, timelock.round, await B.fetchRoundSignature(timelock)), true);
});

console.log('-- sealed to one box, through the other, and handed in together');
const id2 = await deploy(org, 'Sealed');
for (const v of voters) {
  const done = new Promise((resolve) => { const off = v.onEvent((e) => { if (e.action === 'join_contract') { off(); resolve(); } }); });
  await v.join(id2, org.url, org.agent, { source, guest: true });
  await done;
}
const ids2 = voters.map(() => B.voterIdentityFor(B.newVoterSecret(), GROUP));
await org.write(id2, 'add_voters', keysOf(ids2));
const dirs2 = [join(tmp, 'carol'), join(tmp, 'dan')];
for (const [i, dir] of dirs2.entries()) { await box.init(dir, NODE, drandUrls[i]); await box.allow(dir, org.agent, org.url); }
// Collections every 20 s, the last 15 s before the close; three ballots or more go in together.
const HANDIN = { period: 20, margin: 15, grace: 4, least: 3 };
const pair = [await box.serve(dirs2[0], 0, '127.0.0.1', { tickMs: 0, handin: HANDIN }), await box.serve(dirs2[1], 0, '127.0.0.1', { tickMs: 0, handin: HANDIN })];
const at = pair.map((r) => `http://127.0.0.1:${r.port}`);
await ok('each steward names the other box as the one to pass ballots on to', async () => { await box.peer(dirs2[0], at[1]); await box.peer(dirs2[1], at[0]); });
for (const url of at) await post(url, 'serve', { contract: id2, server: org.url, agent: org.agent });
const keys = await ok('each box shows its public hand-in key', async () => Promise.all(at.map(async (url) => { const { key } = await (await fetch(`${url}/handin`)).json(); eq(B.isHandinKey(key), true); return key; })));
const closes2 = now() + 150;
const timelock2 = { chain, round: B.firstRoundFrom(chain, closes2 + MARGIN), sources: at, boxes: at };
const poll2Id = Number(await org.write(id2, 'open_poll', { question: 'Adopt?', kind: 'approval', labels: ['yes', 'no'], credits: 0, min_roll: 3, times: [closes2, closes2 + 7200], timelock: JSON.stringify(timelock2) }));
const poll2 = B.pollOf(poll2Id, await voters[0].read(id2, 'get_poll', { poll_id: poll2Id }));
const roll2 = B.rollOf((await voters[0].read(id2, 'get_roll_commitments')).map(BigInt));
const codes2 = [];
for (const [i, choices] of [[1n, 0n], [0n, 1n], [1n, 1n], [1n, 0n]].entries()) codes2.push(B.encodeBallotCode(id2, (await B.makeBallot({ identity: ids2[i], roll: roll2, poll: poll2, choices, artifacts: ARTIFACTS, rules, singleThread: true })).ballot));
const cast2 = async () => Number((await voters[0].read(id2, 'get_poll', { poll_id: poll2Id })).cast);
const work = async () => { for (let i = 0; i < 2; i++) for (const r of pair) await r.tick(); };
const sealedFor = (i, opener) => B.sealForBox(id2, poll2Id, at[opener], keys[opener], codes2[i]);
/** A voter's ticket for the sealed texts `list`, as a device makes it (handin.ts). */
const ticketFor = async (i, list) => {
  const envelopesHashed = list.map((e) => B.envelopeHash(e.sealed));
  const proof = await B.proveMembership({ identity: ids2[i], roll: roll2, message: B.ticketMessage(envelopesHashed), scope: B.ticketScope(poll2.scope), artifacts: ARTIFACTS, singleThread: true });
  return { root: proof.root.toString(), nullifier: proof.nullifier.toString(), points: proof.points.map(String), envelopes: envelopesHashed };
};
// Sealed once per ballot and box, as a device does, with one ticket per box for its own text alone
// (handin.ts, ticketsFor): a second try sends the same texts.
const envelopes = [];
for (const i of codes2.keys()) {
  const pairOf = [sealedFor(i, 1), sealedFor(i, 0)];
  const made = [];
  for (const e of pairOf) made.push({ ...e, ticket: await ticketFor(i, [e]) });
  envelopes.push(made);
}
const through = (i) => Promise.all([B.passBallot(at[0], envelopes[i][0]), B.passBallot(at[1], envelopes[i][1])]);
const fileOf = async (dir, name) => JSON.parse(await readFile(join(dir, name), 'utf8'));
const last2 = B.lastCollection(closes2, HANDIN);
// Room before the next collection for the two steps that must fall between collections.
const roomy = async () => { if (B.collectionFor(closes2, now(), HANDIN) - now() < 6) await until(B.collectionFor(closes2, now(), HANDIN) + HANDIN.grace + 1); };

// The boxes look at the vote on their own rounds: that is when they read its poll and its roll.
await work();
await ok('each box gives its digest of the vote, from what it holds, and it is the one a device works out', async () => {
  const before = pair.map((r) => r.reads());
  const mine = B.voteDigest(id2, poll2, roll2.root, 'check');
  eq(await B.boxDigests(at, id2, poll2Id), [mine, mine]);
  eq(B.agreement(await B.boxDigests(at, id2, poll2Id), mine), 'agree');
  eq(pair.map((r) => r.reads()), before);
});
await ok('a device that was told another roll or another scope sees that the boxes differ', async () => {
  const digests = await B.boxDigests(at, id2, poll2Id);
  eq(B.agreement(digests, B.voteDigest(id2, poll2, B.rollOf([...roll2.members].reverse()).root, 'check')), 'differ');
  eq(B.agreement(digests, B.voteDigest(id2, { ...poll2, scope: poll2.scope + 1n }, roll2.root, 'check')), 'differ');
  eq(B.agreement([null, null], B.voteDigest(id2, poll2, roll2.root, 'check')), 'unknown');
});
await ok('each box looks at its partner and finds it carries the vote, read the same way', async () => {
  const before = pair.map((r) => r.reads());
  for (const r of pair) await r.lookAtPeers();
  for (const [i, url] of at.entries()) eq((await (await fetch(`${url}/health`)).json()).peers, { [at[1 - i]]: 'ok' });
  eq(pair.map((r) => r.reads()), before);
});
await ok('the contract made the scope from the subject and the poll\'s number, as a device works it out', async () => eq(String(poll2.scope), String(B.pollScope('check', poll2Id))));
await roomy();
await ok('two devices give their ballots to each box, sealed to the other: the boxes hold them, and ask their node nothing as the ballots come', async () => {
  const before = pair.map((r) => r.reads());
  for (const i of [0, 1]) for (const a of await through(i)) eq([a.ok, a.message, a.by], [true, 'held', last2 + HANDIN.grace]);
  eq(pair.map((r) => r.reads()), before);
  eq(await cast2(), 0);
});
await ok('a ballot handed in straight before the last collection waits for the box\'s own round: the box asks its node nothing when it comes', async () => {
  const before = pair[1].reads();
  const [a] = await B.submitBallotCode([at[1]], codes2[3]);
  eq([a.ok, a.message], [true, 'held']);
  eq(pair[1].reads(), before);
});
await ok('a device that sends the same sealed ballot again adds nothing: a group of three is three voters', async () => {
  for (const a of await through(0)) eq(a.message, 'held');
  for (const dir of dirs2) eq((await fileOf(dir, 'held.json')).length, 2);
});
await ok('a carrier takes no sealed text without a ticket, so no one can fill it with junk', async () => {
  const { ticket: _, ...bare } = envelopes[2][0];
  const out = await post(at[0], 'pass', bare);
  eq([out.status, out.message], [400, 'a sealed ballot needs its ticket']);
});
await ok('nor junk under another voter\'s ticket', async () => {
  const junk = B.sealForBox(id2, poll2Id, at[1], keys[1], 'junk');
  const out = await post(at[0], 'pass', { ...junk, ticket: envelopes[2][0].ticket });
  eq([out.status, out.message], [400, 'the ticket is not for this sealed ballot']);
  const listed = await post(at[0], 'pass', { ...junk, ticket: { ...envelopes[2][0].ticket, envelopes: [...envelopes[2][0].ticket.envelopes, B.envelopeHash(junk.sealed)] } });
  eq([listed.status, listed.message], [400, 'Invalid ticket']);
});
await ok('a voter with a valid ticket gets one sealed text carried, not two: the other box cannot pad a group with its own', async () => {
  const other = B.sealForBox(id2, poll2Id, at[1], keys[1], codes2[0]);
  const out = await post(at[0], 'pass', { ...other, ticket: await ticketFor(0, [other]) });
  eq([out.status, out.message], [409, 'This voter has already voted']);
  eq((await fileOf(dirs2[0], 'held.json')).length, 2);
});
await ok('the box a ballot goes through keeps it unread, with no time and no address', async () => {
  const held = await fileOf(dirs2[0], 'held.json');
  eq(held.length, 2);
  for (const h of held) {
    eq(Object.keys(h).sort(), ['closes_at', 'contract', 'due', 'poll_id', 'sealed', 'to']);
    eq(h.to, at[1]);
    eq(B.openPassed((await readFile(join(dirs2[0], 'handin.key'), 'utf8')).trim(), h), null, 'the carrier opens it');
  }
  const opened = held.map((h) => B.openPassed((readFileSync(join(dirs2[1], 'handin.key'), 'utf8')).trim(), h)).sort();
  eq(opened, [codes2[0], codes2[1]].sort());
});
const first = B.collectionFor(closes2, now(), HANDIN);
await until(first + HANDIN.grace + 1);
await ok('at the collection two are too few to pass on: each box keeps them, still unread', async () => {
  await work();
  for (const dir of dirs2) eq((await fileOf(dir, 'held.json')).length, 2);
  eq(await cast2(), 0);
});
await roomy();
await ok('a third ballot comes; nothing moves between collections', async () => {
  for (const a of await through(2)) eq(a.message, 'held');
  await work();
  for (const dir of dirs2) eq((await fileOf(dir, 'held.json')).length, 3);
  eq(await cast2(), 0);
});
await ok('while they hold ballots, /health tells nothing of whose they are', async () => {
  const theirs = [...secrets(), ...codes2, ...envelopes.flat().flatMap((e) => [e.sealed, e.ticket.nullifier])];
  for (const url of at) eq(saysNothingOfVoters(await (await fetch(`${url}/health`)).json(), theirs), []);
});
await until(B.collectionFor(closes2, now(), HANDIN) + HANDIN.grace + 1);
await ok('at the next collection there are three: each box passes them on, and they go in together with the one handed in straight', async () => {
  await work();
  eq(await cast2(), 4);
  for (const dir of dirs2) {
    eq((await fileOf(dir, 'held.json')).length, 0);
    eq((await fileOf(dir, 'pool.json')).ballots.length, 0);
  }
});
await ok('a sealed ballot that has gone on cannot be sent back to be carried in a later group', async () => {
  const out = await post(at[0], 'pass', envelopes[0][0]);
  eq([out.status, out.message], [200, 'held']);
  eq((await fileOf(dirs2[0], 'held.json')).length, 0);
  const remembered = Object.keys(await fileOf(dirs2[0], 'tickets.json'));
  eq([remembered.length, [...remembered].sort()], [3, remembered]);
});
await ok('a box passes on only to a box its steward named', async () => {
  const out = await post(at[0], 'pass', { ...sealedFor(3, 1), to: 'http://127.0.0.1:9' });
  eq([out.status, out.message], [400, 'this box does not pass ballots on to that box']);
});
await ok('a ballot a box cannot look at just now is named, so the box that passed it on keeps it', async () => {
  // Sealed to this box, for a ballot contract it does not serve (yet).
  const elsewhere = '0x' + '22'.repeat(32);
  const out = await post(at[1], 'sealed', { sealed: [B.sealForBox(elsewhere, 1, at[1], keys[1], B.encodeBallotCode(elsewhere, B.decodeBallotCode(codes2[3]).ballot))] });
  eq([out.ok, out.taken, out.again], [true, 0, [0]]);
});
await ok('a seal moved to another poll opens nowhere', async () => eq((await post(at[1], 'sealed', { sealed: [{ ...sealedFor(3, 1), poll_id: poll2Id + 1 }] })).taken, 0));
await ok('the last voter pastes a sealed ballot into a box\'s page by hand', async () => {
  const res = await fetch(`${at[0]}/`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: B.encodePassCode(envelopes[3][0]) }) });
  const text = await res.text();
  eq([res.status, /The box has your ballot|Your ballot is in the box/.test(text)], [200, true]);
});
await until(last2 + HANDIN.grace + 1);
await ok('after the last collection whatever a box holds goes in', async () => { await work(); eq(await cast2(), 4); });
await ok('and a ballot that comes now is passed on and handed in at once', async () => {
  const [a] = await B.submitBallotCode([at[0]], codes2[0]);
  eq([a.ok, a.message], [true, 'already recorded']);
});
await until(B.opensAt(poll2) + 3);
await ok('the boxes count the sealed vote like any other', async () => {
  await work();
  const p = await voters[0].read(id2, 'get_poll', { poll_id: poll2Id });
  eq([p.totals, p.cast, p.counted, p.spoiled], [['3', '2'], '4', '4', '0']);
});
for (const r of pair) await r.stop();

await running[1].stop();
standIn?.close();
await rm(tmp, { recursive: true, force: true });
await B.shutdownProver();
finish(org, mallory, ...voters);
