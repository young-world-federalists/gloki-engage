// The whole secret ballot through two ballot boxes, on a real node: voters
// enrol in their own name, send ballot codes to the boxes over HTTP (one by the
// paste-in page), and after the close a box collects both signature parts and
// the contract counts. Needs: node tools/ballot-box/fetch-artifacts.mjs
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agent, ok, refused, eq, finish, NODE } from './lib.mjs';
import { ARTIFACTS, CONTRACT, ballotSource } from '../ballot-box/source.mjs';
import * as box from '../ballot-box/box.mjs';
import * as B from '../../src/services/ballot/index.ts';

console.log('Ballot boxes');
const source = await ballotSource();
const now = () => Math.floor(Date.now() / 1000);
const tmp = await mkdtemp(join(tmpdir(), 'ballot-box-'));
const GENESIS = now() - 60, PERIOD = 3, MARGIN = 5; // a real poll keeps the device's default margin, 60 s
const schedule = { genesis_time: GENESIS, period: PERIOD };

const org = await agent();
const id = await org.deploy({ name: CONTRACT, ...(await org.compile(source, CONTRACT)), constructor: { title_: 'Boxes', open_to_all: true }, source });
const voters = [await agent(), await agent(), await agent()];
for (const v of voters) {
  const done = new Promise((resolve) => { const off = v.onEvent((e) => { if (e.action === 'join_contract') { off(); resolve(); } }); });
  await v.join(id, org.url, org.agent, { source, guest: true });
  await done;
}

console.log('-- two boxes, each with its own agent and its own beacon share');
const dirs = [join(tmp, 'eston'), join(tmp, 'ouri')];
const made = [];
for (const dir of dirs) made.push(await ok(`init ${dir.split('/').pop()}`, async () => { const m = await box.init(dir, NODE, GENESIS, PERIOD); await box.joinContract(dir, org.url, org.agent, id); return m.agent; }));
const running = [await box.serve(dirs[0], 0), await box.serve(dirs[1], 0)];
const urls = running.map((r) => `http://127.0.0.1:${r.port}`);
const infos = await Promise.all(urls.map(async (u) => (await fetch(`${u}/beacon/info`)).json()));
const chain = await ok('the organizer builds the beacon from the boxes\' published shares', async () => B.beaconOf(infos.map((i) => i.share), schedule));
await ok('a box that copies the other\'s key, or makes one up, is refused', async () => {
  for (const bad of [[infos[0].share, infos[0].share], [infos[0].share, { ...infos[1].share, possession: infos[0].share.possession }]]) {
    try { B.beaconOf(bad, schedule); } catch (e) { eq(e.code, 'bad-beacon'); continue; }
    throw new Error('accepted');
  }
});
await ok('a box\'s share is no use on another schedule', async () => {
  try { B.beaconOf(infos.map((i) => i.share), { genesis_time: GENESIS + 3600, period: PERIOD }); } catch (e) { return eq(e.code, 'bad-beacon'); }
  throw new Error('accepted');
});

console.log('-- roll and poll');
const identities = voters.map(() => B.voterIdentityFor(B.newVoterSecret(), id));
for (let i = 0; i < voters.length; i++) await voters[i].write(id, 'enroll', { commitment: B.commitmentOf(identities[i]).toString() });
await org.write(id, 'close_roll');
const closes = now() + Number(process.env.BALLOT_OPEN_SECONDS ?? 40);
const timelock = { kind: 'boxes', chain, round: B.firstRoundFrom(chain, closes + MARGIN), sources: urls.map((url, i) => ({ url, share: infos[i].share })) };
// What the voters' devices were told to accept: this beacon and no other.
const rules = { trustedBeacons: [chain.hash], margin: MARGIN };
const pollId = Number(await ok('poll opens, sealed to the first round after its close', () => org.write(id, 'open_poll', { question: 'Adopt?', kind: 'approval', options: 2, credits: 0, closes_at: closes, opening_ends_at: closes + 7200, timelock: JSON.stringify(timelock), salt: 42 })));
const poll = B.pollOf(pollId, await voters[0].read(id, 'get_poll', { poll_id: pollId }));
const roll = B.rollOf((await voters[0].read(id, 'get_roll_members'))[1].map(BigInt));
await ok('a device refuses a poll that an organizer made unsafe', async () => {
  const mine = B.boxShareOf(B.newBoxSecret(), schedule);
  const unsafe = {
    'a round before the close': { ...timelock, round: timelock.round - 5 },
    'the organizer\'s own key under the boxes\' names': { ...timelock, chain: { ...chain, public_key: mine.public_key } },
    'a later schedule, so the round is already signed': { ...timelock, chain: { ...chain, genesis_time: GENESIS + 3600 } },
    'a beacon of the organizer\'s own box': { ...timelock, chain: B.beaconOf([mine], schedule), sources: [{ url: urls[0], share: mine }] },
  };
  for (const [what, bad] of Object.entries(unsafe)) {
    try { B.assertSafeToSeal(bad, poll.closes_at, poll.opening_ends_at, rules); } catch (e) { eq(e.code, 'unsafe-timelock', what); continue; }
    throw new Error(`accepted: ${what}`);
  }
  B.assertSafeToSeal(poll.timelock, poll.closes_at, poll.opening_ends_at, rules);
});

console.log('-- voting');
const ballots = [];
for (const [i, choices] of [[1n, 0n], [1n, 1n], [0n, 1n]].entries()) ballots.push(await B.makeBallot({ identity: identities[i], roll, poll, choices, artifacts: ARTIFACTS, rules, singleThread: true }));
const codes = ballots.map((b) => B.encodeBallotCode(id, b.ballot));
await ok('voter 1 sends the code to both boxes: one records it, the other finds it recorded', async () => {
  const answers = await B.submitBallotCode(urls, codes[0]);
  eq(answers.map((a) => a.ok), [true, true]);
  eq(answers.map((a) => a.message).sort(), ['already recorded', 'recorded']);
});
await ok('voter 2 pastes the code into a box\'s page (no script, works in Tor Browser)', async () => {
  const page = await (await fetch(urls[1])).text();
  if (/<script/i.test(page)) throw new Error('the page has a script');
  const res = await fetch(urls[1], { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: codes[1].replace(/(.{60})/g, '$1\n') }) });
  const text = await res.text();
  if (!text.includes('Your ballot is in the box')) throw new Error(text.slice(0, 200));
});
await ok('voter 3 uses one box only', async () => eq((await B.submitBallotCode([urls[0]], codes[2]))[0].ok, true));
await ok('a second, different ballot from voter 1 is refused by the box', async () => {
  const again = await B.makeBallot({ identity: identities[0], roll, poll, choices: [0n, 0n], artifacts: ARTIFACTS, rules, singleThread: true });
  const [a] = await B.submitBallotCode([urls[1]], B.encodeBallotCode(id, again.ballot));
  eq(a.ok, false);
  return a.message;
});
await ok('a box checks the proof itself: a changed ballot never reaches the node', async () => {
  const forged = { ...ballots[2].ballot, sealed_choices: ballots[1].ballot.sealed_choices };
  const [a] = await B.submitBallotCode([urls[0]], B.encodeBallotCode(id, forged));
  eq([a.ok, a.message], [false, 'Invalid proof']);
});
await ok('a damaged code and a code for another contract are refused', async () => {
  eq((await B.submitBallotCode([urls[0]], codes[0].slice(0, -9)))[0].ok, false);
  const [a] = await B.submitBallotCode([urls[0]], B.encodeBallotCode('0x' + '11'.repeat(32), ballots[0].ballot));
  eq(a, { url: urls[0], ok: false, message: 'this box does not serve that ballot' });
});
await ok('the ledger names the boxes, not the voters: every voter finds a receipt', async () => {
  for (const [i, b] of ballots.entries()) eq((await voters[i].read(id, 'ballot_of', { poll_id: pollId, nullifier: b.receipt.nullifier.toString() }))[1], B.toHex(b.ballot.commitment));
  eq((await voters[0].read(id, 'get_poll', { poll_id: pollId })).cast, '3');
});
await ok('before the close a box refuses to sign the round', async () => eq((await fetch(`${urls[0]}/beacon/rounds/${timelock.round}`)).status, 425));
await refused('so nobody can collect the round early', 'not due yet', () => B.fetchRoundSignature(timelock));

const wait = Math.max(0, B.opensAt(poll) - now() + 2);
console.log(`-- the close (waiting ${wait} s)`);
await new Promise((r) => setTimeout(r, wait * 1000));
await ok('one box collects both parts, decrypts and hands the openings to the contract', async () => {
  const result = await box.count(dirs[1], id, pollId);
  eq(result.totals, ['2', '2']);
  eq([result.cast, result.counted, result.spoiled, result.unreadable.length], ['3', '3', '0', 0]);
  return result;
});
await ok('with one box down the poll cannot be opened (both are needed)', async () => {
  await running[0].stop();
  try { await B.fetchRoundSignature(timelock); } catch (e) { return eq(e.code, 'network'); }
  throw new Error('opened');
});

await running[1].stop();
await rm(tmp, { recursive: true, force: true });
await B.shutdownProver();
finish(org, ...voters);
