// The pilot round's two secret polls (docs/PILOT.md, decision 6), whole, through ballot boxes that are
// already running: one SecretBallot contract, an approval and a quadratic poll on the same drafts, four
// people who cast both and one who casts the deciding ballot alone, the boxes' count, and a recount from
// unsigned reads. The calls are the ones src/services/pilot/real/twoBallots.ts makes, in its order, and the
// checks and the arithmetic are its own (twoBallotsCore.ts, rules.ts).
//
//   node tools/ibc-check/pilot-ballot.mjs
//
// The boxes and their chain come from VITE_BALLOT_NETWORK (the environment, else .env.local). The boxes
// must serve this script's organizer, so it is for boxes set up to try things out (`allow <dir> '*'`).
// PILOT_OPEN_SECONDS (default 400) must be longer than the boxes' hand-in margin, or no ballot waits for
// others. A run takes about eight minutes.
import { readFileSync } from 'node:fs';
import { Ibc, agent, ok, refused, eq, finish } from './lib.mjs';
import { ARTIFACTS, CONTRACT, ballotSource } from '../ballot-box/source.mjs';
import * as B from '../../src/services/ballot/index.ts';
import * as core from '../../src/services/pilot/real/twoBallotsCore.ts';
import { labelFor } from '../../src/services/pilot/rules.ts';

const VERIFICATION_KEY = JSON.parse(readFileSync(new URL('../../src/services/ballot/semaphore-16.json', import.meta.url), 'utf8'));
const setting = process.env.VITE_BALLOT_NETWORK
  ?? readFileSync(new URL('../../.env.local', import.meta.url), 'utf8').match(/^VITE_BALLOT_NETWORK=(.*)$/m)?.[1];
if (!setting) throw new Error('no VITE_BALLOT_NETWORK: this check needs running ballot boxes');
const net = JSON.parse(setting);
const chain = B.beaconChainOf(net.chain);
const boxes = net.boxes.map((b) => B.trimBoxUrl(b.url));
const keys = net.boxes.map((b) => b.key);
if (boxes.length !== 2 || !keys.every(B.isHandinKey)) throw new Error('this check needs two boxes with hand-in keys');
const OPEN = Number(process.env.PILOT_OPEN_SECONDS ?? 400);

const started = Date.now();
const now = () => Date.now() / 1000;
const say = (text) => console.log(`[${Math.round((Date.now() - started) / 1000)} s] ${text}`);
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const must = (value, what) => { if (value === undefined) { console.log(`cannot go on without: ${what}`); process.exit(1); } return value; };

console.log('The pilot round\'s two ballots');
const handin = (await (await fetch(`${boxes[0]}/handin`)).json()).rules;
if (OPEN <= handin.margin) throw new Error(`the vote must stay open longer than the boxes' margin, ${handin.margin} s`);

// ─── Set-up, as setUpTwoPolls does it ───────────────────────────────────────
const SUBJECT = `0x${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex')}`; // the round's issue
const COMMUNITY = `0x${'c0'.repeat(32)}`;
const drafts = [[4, 'Peace'], [2, 'Climate'], [9, 'Parliament']].map(([id, title]) => ({ id, title, body: `The text on ${title}.` }));
const labels = drafts.map(labelFor);
const org = await agent();
const source = await ballotSource();
const compiled = await org.compile(source, CONTRACT);
const id = must(await ok('one ballot contract', () => org.deploy({ name: CONTRACT, ...compiled, constructor: { title_: 'Vote', subject_: SUBJECT }, source })), 'a contract');
await org.setPublic(id, true);
const people = Array.from({ length: 5 }, () => B.voterIdentityFor(B.newVoterSecret(), COMMUNITY));
const late = B.voterIdentityFor(B.newVoterSecret(), COMMUNITY);
const keysOf = (list) => ({ key_xs: list.map((i) => B.keyValues(i).key_x), key_ys: list.map((i) => B.keyValues(i).key_y) });
await org.write(id, 'add_voters', keysOf(people));
const closes = Math.floor(now()) + OPEN;
const round = B.firstRoundFrom(chain, closes + B.SEAL_MARGIN_SECONDS);
const times = [closes, B.roundTime(chain, round) + 24 * 3600];
const timelock = JSON.stringify({ chain, round, sources: boxes, boxes });
const openPoll = async (kind, credits) => Number(await org.write(id, 'open_poll', { question: 'Vote', kind, labels, credits, min_roll: 3, times, timelock }));
await ok('poll 1, the deciding method, opens', async () => eq(await openPoll('approval', 0), 1));
await refused('the first poll closes the roll: nobody is added between the two', 'The roll is closed', () => org.write(id, 'add_voters', keysOf([late])));
await ok('poll 2, the comparison, opens on the same labels and closing time', async () => eq(await openPoll('quadratic', 100), 2));
await refused('nor after them', 'The roll is closed', () => org.write(id, 'add_voters', keysOf([late])));
const post = async (url, path, value) => (await fetch(`${url}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) })).json();
for (const url of boxes) await ok(`${url} serves the ballot on request`, async () => eq((await post(url, 'serve', { contract: id, server: org.url, agent: org.agent })).ok, true));

// ─── A device's reading: unsigned, one get_vote per poll ────────────────────
const publicRead = (method, values) => Ibc.publicRead(org.url, org.agent, id, method, values);
const rules = { trustedBeacons: [chain.hash] }; // the app's own margins
async function readPoll(n) {
  const vote = await publicRead('get_vote', { poll_id: n });
  const poll = B.pollOf(n, vote.poll);
  let safe = true;
  try { B.assertSafeToSeal(poll.timelock, poll.closes_at, poll.opening_ends_at, rules); } catch { safe = false; }
  const commitments = vote.commitments.map(BigInt);
  return {
    poll, vote, roll: B.rollOf(commitments),
    facts: {
      poll: n, kind: poll.kind, labels: poll.labels, credits: poll.credits, minRoll: poll.min_roll, closesAt: poll.closes_at, opensAt: B.opensAt(poll),
      openingEndsAt: poll.opening_ends_at, cast: Number(vote.poll.cast), counted: Number(vote.poll.counted), spoiled: Number(vote.poll.spoiled),
      safe, subject: vote.subject, scope: poll.scope, ownScope: B.pollScope(vote.subject, n), roll: commitments,
    },
  };
}
const approval = await readPoll(1);
const quadratic = await readPoll(2);
const expected = { decides: 'approval', credits: 100, round: SUBJECT };
await ok('a device takes the two polls for the round\'s vote', async () => eq(core.pairProblem(approval.facts, quadratic.facts, expected), null));
await ok('and refuses them for another round, or under another deciding method', async () => {
  for (const other of [{ ...expected, round: 'another' }, { ...expected, decides: 'quadratic' }]) if (!core.pairProblem(approval.facts, quadratic.facts, other)) throw new Error('taken');
});
await ok('the two polls have different scopes, for ballots and for tickets', async () => {
  const scopes = [approval, quadratic].flatMap(({ poll }) => [poll.scope, B.ticketScope(poll.scope)]);
  eq(new Set(scopes).size, 4);
});
await ok('both boxes answer for both polls with the digest this device works out', async () => {
  for (let i = 0; i < 20; i++) {
    const said = await Promise.all([approval, quadratic].map(async ({ poll, roll, vote }) => {
      const mine = B.voteDigest(id, poll, roll.root, vote.subject);
      return (await B.boxDigests(boxes, id, poll.id)).map((d) => (d === null ? 'silent' : d === mine));
    }));
    if (said.flat().every((s) => s === true)) return;
    if (said.flat().includes(false)) throw new Error('a box read something else');
    await sleep(3);
  }
  throw new Error('no answer from both boxes in 60 s');
});
say('the vote is open and both boxes agree with this device');

// ─── Voting, as sendBallots does it: every ballot made and kept first, then all handed in ───
async function makeOne(identity, { poll, roll }, numbers) {
  const { ballot } = await B.makeBallot({ identity, roll, poll, choices: numbers.map(BigInt), artifacts: ARTIFACTS, rules, singleThread: true });
  const code = B.encodeBallotCode(id, ballot);
  const envelopes = [1, 0].map((opener) => B.sealForBox(id, poll.id, boxes[opener], keys[opener], code));
  const hashes = envelopes.map((e) => B.envelopeHash(e.sealed));
  const p = await B.proveMembership({ identity, roll, message: B.ticketMessage(hashes), scope: B.ticketScope(poll.scope), artifacts: ARTIFACTS, singleThread: true });
  const ticket = { root: p.root.toString(), nullifier: p.nullifier.toString(), points: p.points.map(String), envelopes: hashes };
  return { ballot, ticket, sealed: envelopes.map((e) => ({ ...e, ticket })) };
}
const handIn = (made) => Promise.all(made.sealed.map((e, i) => B.passBallot(boxes[i], e)));
const bothHold = (answers) => eq(answers.map((a) => [a.ok, a.message]), [[true, 'held'], [true, 'held']]);

const ids = core.draftIdsOf(labels);
const votes = [
  { approval: [4, 2], quadratic: { 4: 8, 2: 6 } },
  { approval: [2], quadratic: { 2: 10 } },
  { approval: [2, 9], quadratic: { 9: 9, 2: 4 } },
  { approval: [4], quadratic: { 4: 5, 9: 5 } },
  { approval: [9], quadratic: {} }, // the deciding ballot alone
];
const sent = [];
for (const [i, choices] of votes.entries()) {
  const both = i < 4;
  await ok(`person ${i + 1} ${both ? 'casts both ballots' : 'casts the deciding ballot alone'}, sealed both ways`, async () => {
    const t = Date.now();
    const made = [];
    for (const p of both ? [approval, quadratic] : [approval]) {
      eq(core.choiceProblem(p.poll.kind, choices, ids, p.poll.credits), null);
      made.push(await makeOne(people[i], p, core.numbersFor(p.poll.kind, choices, ids)));
    }
    const making = Date.now() - t;
    for (const m of made) bothHold(await handIn(m));
    sent.push(made);
    return { making_ms: making, all_ms: Date.now() - t };
  });
}
must(sent[4], 'five people\'s ballots');
await ok('one person\'s two ballots, and their two tickets, share no serial number', async () => {
  const serials = sent[0].flatMap((m) => [m.ballot.nullifier.toString(), m.ticket.nullifier]);
  eq(new Set(serials).size, 4);
});
await ok('the same ballot sent again is held as before', async () => bothHold(await handIn(sent[0][1])));
await ok('a second ballot by the same person in the same poll is not taken by a box', async () => {
  const again = await handIn(await makeOne(people[1], approval, [1, 1, 1]));
  eq(again.map((a) => [a.ok, a.message]), [[false, 'This voter has already voted'], [false, 'This voter has already voted']]);
});
say('nine ballots handed in');
const cast = (ballot) => org.write(id, 'cast', B.castValues(ballot));
const madeFor = (poll) => B.makeBallot({ identity: people[4], roll: quadratic.roll, poll, choices: [1n, 0n, 0n], artifacts: ARTIFACTS, rules, singleThread: true });
await refused('a ballot made for a scope that is not the poll\'s', 'Invalid proof', async () => cast((await madeFor({ ...quadratic.poll, scope: quadratic.poll.scope + 1n })).ballot));
await refused('a ballot made for poll 1 and handed in for poll 2', 'Invalid proof', async () => cast({ ...sent[4][0].ballot, poll_id: 2 }));

const until = async (what, wanted, limit) => {
  let have;
  while (now() < limit) {
    have = await Promise.all([1, 2].map(async (n) => Number((await org.read(id, 'get_poll', { poll_id: n }))[what])));
    if (have.every((v, i) => v >= wanted[i])) return eq(have, wanted);
    await sleep(2);
  }
  throw new Error(`${what} is ${JSON.stringify(have)}, not ${JSON.stringify(wanted)}`);
};
await ok('the boxes put five and four ballots on the ledger before the close', () => until('cast', [5, 4], closes));
say(`on the ledger, ${Math.round(closes - now())} s before the close`);
await ok('before the close there are no totals', async () => eq((await publicRead('get_poll', { poll_id: 1 })).totals, ['0', '0', '0']));
await sleep(Math.max(0, closes - now() + 1));

// ─── The count, and the same count from unsigned reads ──────────────────────
await ok('the boxes open and count both polls by themselves', () => until('counted', [5, 4], closes + 300));
say(`counted, ${Math.round(now() - closes)} s after the close`);
const after = [await readPoll(1), await readPoll(2)];
await ok('the vote now reads as counted, and final', async () => {
  eq(core.pairProblem(after[0].facts, after[1].facts, expected), null);
  eq([core.statusOf(after[0].facts, after[1].facts, now()), core.isFinal(after[0].facts, after[1].facts, now())], ['counted', true]);
});
await ok('the ledger\'s totals are the ones expected', async () => eq(after.map((p) => p.vote.poll.totals), [['2', '3', '2'], ['13', '20', '14']]));
const signature = await B.fetchRoundSignature({ ...approval.poll.timelock, sources: boxes });
const listed = async (n) => B.castBallotsOf(await publicRead('get_ballots', { poll_id: n, first: 1, limit: 200 }));
const here = [];
for (const [i, { poll }] of after.entries()) here.push(await ok(`poll ${i + 1}: opened and counted here, whatever the ledger says, it comes to the same`, async () => {
  const ballots = (await listed(poll.id)).map((b) => ({ ...b, state: 0 }));
  const { openings } = await B.openBallots(poll, ballots, signature);
  const { totals, counted, spoiled } = B.countOpenings(poll, openings);
  eq(totals.map(String), after[i].vote.poll.totals);
  return { totals: totals.map(Number), cast: ballots.length, counted, spoiled };
}));
await ok('the round\'s result: approval decides, draft 2 wins, both methods agree on it', async () => {
  const result = core.roundResult('approval', ids, here[0], here[1], after[0].facts.roll.length);
  eq([result.winner, result.tie.tied, result.agreement.sameWinner, result.eligible, result.deciding.cast, result.comparison.cast], [2, [], true, 5, 5, 4]);
  return { approval: result.deciding.totals, quadratic: result.comparison.totals };
});
for (const { poll, roll, vote } of after) await ok(`poll ${poll.id}: the recount matches, proofs included, and a changed total does not`, async () => {
  const reported = { totals: vote.poll.totals.map(BigInt), counted: Number(vote.poll.counted), spoiled: Number(vote.poll.spoiled) };
  const check = { root: roll.root, verificationKey: VERIFICATION_KEY };
  const found = await B.recount(poll, await listed(poll.id), signature, reported, check);
  eq(found, { agrees: true, ballots: poll.id === 1 ? 5 : 4 });
  eq((await B.recount(poll, await listed(poll.id), signature, { ...reported, totals: reported.totals.map((t, i) => (i === 0 ? t + 1n : t)) }, check)).agrees, false);
});

await B.shutdownProver();
say('done');
finish(org);
