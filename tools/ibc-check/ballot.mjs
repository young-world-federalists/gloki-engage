// SecretBallot.sol on a real node: a roll the organizer writes and the first poll closes, three
// polls, ballots handed in by an agent that is not a voter, the count, and everything the
// contract must refuse. Then a vote of 150 ballots, read back page by page as the app reads it.
import { Ibc, agent, ok, refused, eq, finish } from './lib.mjs';
import { ARTIFACTS, CONTRACT, ballotSource } from '../ballot-box/source.mjs';
import * as B from '../../src/services/ballot/index.ts';
import { newTestBeacon } from '../../src/services/ballot/testBeacon.ts';
import { readFileSync } from 'node:fs';

const VERIFICATION_KEY = JSON.parse(readFileSync(new URL('../../src/services/ballot/semaphore-16.json', import.meta.url), 'utf8'));

console.log('SecretBallot');
const source = await ballotSource();
async function join(ibc, host, contract, guest) {
  const done = new Promise((resolve) => { const off = ibc.onEvent((e) => { if (e.action === 'join_contract') { off(); resolve(e); } }); });
  await ibc.join(contract, host.url, host.agent, { source, guest });
  return done;
}
const guestJoin = (ibc, host, contract) => join(ibc, host, contract, true);

const org = await agent();
const compiled = await org.compile(source, CONTRACT);
await ok('compiles on the node', async () => ({ init_code_bytes: compiled.code.length / 2 - 1 }));
const id = await ok('deploys (root, verifier and Poseidon in one agreement)', () => org.deploy({ name: CONTRACT, ...compiled, constructor: { title_: 'Pilot ballot', subject_: '0x' + 'ab'.repeat(32) }, source }));

// The voters never write to the ballot: their keys come from their group's own list (for an issue's vote,
// the community's ballot papers; community.mjs), and the organizer copies them onto the roll.
const outsider = await agent();
const helper = await agent(); // a voter's own agent, used once to hand in someone else's ballot
const box = await agent(); // the ballot box: joins as a guest, is on no roll
for (const p of [outsider, helper, box]) await guestJoin(p, org, id);
await ok('no one joins a ballot as a partner', async () => eq((await join(await agent(), org, id, false)).reply, false));

// Each voter's device: one secret, one identity for their group. Here the group is named by a made-up id.
const GROUP = '0x' + 'c0'.repeat(32);
const identities = [0, 1, 2, 3].map(() => B.voterIdentityFor(B.newVoterSecret(), GROUP));
const late = B.voterIdentityFor(B.newVoterSecret(), GROUP); // has a key, and is not on the roll when the first poll opens
const keysOf = (list) => ({ key_xs: list.map((i) => B.keyValues(i).key_x), key_ys: list.map((i) => B.keyValues(i).key_y) });

console.log('-- the roll');
await refused('only the organizer writes the roll', 'Only the organizer', () => outsider.write(id, 'add_voters', keysOf([identities[0]])));
await refused('keys that do not pair up', 'Mismatched keys', () => org.write(id, 'add_voters', { key_xs: ['1', '2'], key_ys: ['1'] }));
await refused('a key outside the field', 'Not an identity key', () => org.write(id, 'add_voters', { key_xs: ['21888242871839275222246405745257275088548364400416034343698204186575808495617'], key_ys: ['1'] }));
// One entry must be one identity. The circuit hashes leaves and inner nodes alike, so two
// commitments offered as a "key" would hash to the root of a small tree of identities.
await refused('two commitments passed off as a key', 'Not an identity key', () => org.write(id, 'add_voters', { key_xs: [B.commitmentOf(identities[0]).toString()], key_ys: [B.commitmentOf(identities[1]).toString()] }));
await ok('the organizer writes three voters, and the contract\'s Merkle root matches the device\'s', async () => eq(await org.write(id, 'add_voters', keysOf(identities.slice(0, 3))), B.rollOf(identities.slice(0, 3).map(B.commitmentOf)).root.toString()));
await refused('a key that is on the roll already', 'already on the roll', () => org.write(id, 'add_voters', keysOf([identities[3], identities[0]])));
await refused('a roll with the same voter twice in one write', 'already on the roll', () => org.write(id, 'add_voters', keysOf([identities[3], identities[3]])));
const roll3 = B.rollOf((await box.read(id, 'get_roll_commitments')).map(BigInt));
await ok('the roll reads back as commitments, and names nobody', async () => { eq(roll3.members.map(String), identities.slice(0, 3).map((i) => B.commitmentOf(i).toString())); const r = await box.read(id, 'get_roll'); eq(r.root, roll3.root.toString()); eq(await box.read(id, 'subject'), '0x' + 'ab'.repeat(32)); return { size: r.size, depth: r.depth }; });

// The beacon ballots are sealed to: here a stand-in with one key, in drand's
// format. (ballot-box.mjs runs the same vote on real drand daemons.)
const now = () => Math.floor(Date.now() / 1000);
const beacon = newTestBeacon({ genesis_time: now() - 60, period: 3 });
const { chain } = beacon;
const OPEN_FOR = Number(process.env.BALLOT_OPEN_SECONDS ?? 75);
const MARGIN = 5; // a real poll keeps the device's default, 60 s
const closes = now() + OPEN_FOR;
const boxes = ['http://box-1.invalid', 'http://box-2.invalid'];
const timelock = { chain, round: B.firstRoundFrom(chain, closes + MARGIN), sources: boxes, boxes };
// What the voters' devices were told to accept: this beacon and no other.
const rules = { trustedBeacons: [chain.hash], margin: MARGIN };

console.log('-- polls');
const openPoll = (who, over = {}) => who.write(id, 'open_poll', { question: 'Which proposals?', kind: 'approval', labels: ['4', '7', '9'], credits: 0, min_roll: 3, times: [closes, closes + 7200], timelock: JSON.stringify(timelock), ...over });
await refused('only the organizer opens a poll', 'Only the organizer', () => openPoll(outsider));
await refused('unknown kind', 'Unknown kind', () => openPoll(org, { kind: 'ranked' }));
await refused('a close in the past', 'in the future', () => openPoll(org, { times: [1, 2] }));
await refused('opening that would end at the close', 'end after the close', () => openPoll(org, { times: [closes, closes] }));
await refused('quadratic without credits', 'needs 1 to 1,000,000 credits', () => openPoll(org, { kind: 'quadratic' }));
await refused('a poll that would let a lone voter be picked out', 'at least three voters', () => openPoll(org, { min_roll: 2 }));
await refused('no options', 'Invalid number of options', () => openPoll(org, { labels: [] }));
await refused('a label of 65 bytes', 'label is too long', () => openPoll(org, { labels: ['x'.repeat(65), 'b'] }));
await refused('a poll that asks for four voters while the roll holds three', 'Too few voters', () => openPoll(org, { min_roll: 4 }));
await ok('no poll is open yet, so the roll still takes the fourth voter', async () => eq(await org.write(id, 'add_voters', keysOf([identities[3]])), B.rollOf(identities.map(B.commitmentOf)).root.toString()));
const approvalId = Number(await ok('approval poll opens, and the roll closes with it', () => openPoll(org)));
await refused('the roll takes no one after the first poll is opened', 'The roll is closed', () => org.write(id, 'add_voters', keysOf([late])));
const quadraticId = Number(await ok('quadratic poll opens (100 credits)', () => openPoll(org, { kind: 'quadratic', credits: 100, question: 'How strongly?' })));
const wideId = Number(await ok('a poll that asks for a roll of four opens now', () => openPoll(org, { min_roll: 4, question: 'Later?' })));
const approval = B.pollOf(approvalId, await box.read(id, 'get_poll', { poll_id: approvalId }));
const quadratic = B.pollOf(quadraticId, await box.read(id, 'get_poll', { poll_id: quadraticId }));
const wide = B.pollOf(wideId, await box.read(id, 'get_poll', { poll_id: wideId }));
await ok('a poll reads back with its labels and its smallest roll', async () => { eq(approval.labels, ['4', '7', '9']); eq([approval.options, approval.min_roll, wide.min_roll, approval.closes_at], [3, 3, 4, closes]); });
await ok('two polls have different scopes', async () => { if (approval.scope === quadratic.scope) throw new Error('same scope'); });
await ok('each poll\'s scope is the one a device works out from what the ballot is about and the poll\'s number', async () => {
  const subject = await box.read(id, 'subject');
  eq([approval.scope, quadratic.scope, wide.scope].map(String), [approvalId, quadraticId, wideId].map((n) => String(B.pollScope(subject, n))));
});

console.log('-- ballots (handed in by the box, never by the voter)');
const roll = B.rollOf((await box.read(id, 'get_roll_commitments')).map(BigInt));
const makeWith = (identity, r, poll, choices, at) => B.makeBallot({ identity, roll: r, poll, choices: choices.map(BigInt), artifacts: ARTIFACTS, rules, singleThread: true, ...(at ? { now: at } : {}) });
const make = (i, poll, choices) => makeWith(identities[i], roll, poll, choices);
const cast = (who, ballot) => who.write(id, 'cast', B.castValues(ballot));
const a0 = await make(0, approval, [1, 0, 1]);
const a1 = await make(1, approval, [1, 1, 0]);
const started = Date.now();
await ok('the box hands in voter 1\'s approval ballot', async () => { const n = await cast(box, a0.ballot); return { ballot_number: n, ms: Date.now() - started }; });
await refused('the same ballot again', 'already voted', () => cast(box, a0.ballot));
await refused('a second ballot from the same voter', 'already voted', async () => cast(box, (await make(0, approval, [0, 1, 0])).ballot));
await ok('the receipt: the voter finds their ballot by its nullifier', async () => eq(await outsider.read(id, 'ballot_of', { poll_id: approvalId, nullifier: a0.receipt.nullifier.toString() }), ['1', B.toHex(a0.ballot.commitment)]));
await ok('get_vote gives a voter\'s page everything in one read: the roll as commitments, the ballot by its commitment, and no agent', async () => {
  const v = await outsider.read(id, 'get_vote', { poll_id: approvalId });
  eq(Object.keys(v).filter((k) => !/^\d+$/.test(k)).sort(), ['ballots', 'commitments', 'poll', 'subject']);
  eq(v.subject, await outsider.read(id, 'subject'));
  eq(v.commitments, await outsider.read(id, 'get_roll_commitments'));
  eq([v.poll.question, v.poll.cast, v.poll.labels], ['Which proposals?', '1', ['4', '7', '9']]);
  eq(v.ballots, [B.toHex(a0.ballot.commitment)]);
});
await refused('get_vote for a poll the ballot does not hold', 'Unknown poll', () => outsider.read(id, 'get_vote', { poll_id: 99 }));
await ok('no receipt for a nullifier that did not vote', async () => eq((await outsider.read(id, 'ballot_of', { poll_id: approvalId, nullifier: '12345' }))[0], '0'));
await refused('a box swaps the sealed choices', 'Invalid proof', () => cast(box, { ...a1.ballot, sealed_choices: a0.ballot.sealed_choices }));
await refused('a box swaps the commitment', 'Invalid proof', () => cast(box, { ...a1.ballot, commitment: a0.ballot.commitment }));
await refused('a ballot moved to the other poll', 'Invalid proof', () => cast(box, { ...a1.ballot, poll_id: quadraticId }));
await refused('a nullifier outside the field (the same one again, shifted)', 'Invalid nullifier', () => cast(box, { ...a0.ballot, nullifier: a0.ballot.nullifier + 21888242871839275222246405745257275088548364400416034343698204186575808495617n }));
await refused('a ballot made for the first three voters alone: every ballot names the one roll', 'Unknown roll', async () => cast(box, (await makeWith(identities[2], roll3, approval, [1, 0, 0])).ballot));
const fakeRoll = B.rollOf([...identities.map(B.commitmentOf), B.commitmentOf(late)]);
const strangers = await makeWith(late, fakeRoll, approval, [1, 1, 1]);
await refused('someone who is not on the roll, with a roll of their own making', 'Unknown roll', () => cast(box, strangers.ballot));
await refused('the same, naming the real roll', 'Invalid proof', () => cast(box, { ...strangers.ballot, root: roll.root }));
await ok('voter 2\'s ballot goes in, sent by another voter\'s agent', () => cast(helper, a1.ballot));
await ok('voter 1 votes in the quadratic poll with the same identity', async () => cast(box, (await make(0, quadratic, [6, 8, 0])).ballot));
await ok('voter 2: 10 votes on one option', async () => cast(box, (await make(1, quadratic, [0, 0, 10])).ballot));
await ok('voter 4 votes in "Later?"', async () => cast(box, (await make(3, wide, [1, 0, 0])).ballot));
await ok('voter 1 votes there too', async () => cast(box, (await make(0, wide, [1, 1, 0])).ballot));
// A voter who breaks the rules on purpose: the device refuses, so build the ballot by hand.
await ok('the device refuses an over-budget ballot', async () => { try { await make(2, quadratic, [9, 9, 0]); } catch (e) { return eq(e.code, 'invalid-choices'); } throw new Error('made it'); });
const cheat = await makeWith(identities[2], roll, { ...quadratic, credits: 1000 }, [9, 9, 0]);
await ok('voter 3 hands in an over-budget ballot anyway (sealed, so nobody can tell yet)', () => cast(box, cheat.ballot));
await refused('opening before the close', 'still open', () => box.write(id, 'open_ballots', B.openValues(approvalId, [{ number: 1, choices: a0.receipt.choices, salt: a0.receipt.salt }])));
await ok('before the close the contract shows no totals', async () => { const p = await box.read(id, 'get_poll', { poll_id: approvalId }); eq(p.totals, ['0', '0', '0']); eq(p.cast, '2'); });

console.log(`-- the close (waiting ${Math.max(0, B.opensAt(approval) - now())} s for the round)`);
await new Promise((r) => setTimeout(r, Math.max(0, B.opensAt(approval) - now() + 2) * 1000));
// Made as a device with a slow clock would make it.
const tooLate = await makeWith(identities[2], roll, approval, [1, 1, 1], closes - 1);
await refused('a ballot after the close', 'The poll is closed', () => cast(box, tooLate.ballot));
await refused('the roll stays closed after the close', 'The roll is closed', () => org.write(id, 'add_voters', keysOf([late])));
const signature = await ok('the round is out, and checks against the chain', async () => { const s = beacon.sign(timelock.round); eq(B.checkRoundSignature(chain, timelock.round, s), true); return s; });

console.log('-- the count (by an agent that is neither organizer nor voter)');
for (const [poll, expect] of [[approval, { totals: ['2', '1', '1'], counted: '2', spoiled: '0' }], [quadratic, { totals: ['6', '8', '10'], counted: '2', spoiled: '1' }], [wide, { totals: ['2', '1', '0'], counted: '2', spoiled: '0' }]]) {
  const sealed = [...B.castBallotsOf(await outsider.read(id, 'get_ballots', { poll_id: poll.id, first: 1, limit: 2 })), ...B.castBallotsOf(await outsider.read(id, 'get_ballots', { poll_id: poll.id, first: 3, limit: 100 }), 3)];
  const { openings, unreadable } = await B.openBallots(poll, sealed, signature);
  await ok(`${poll.kind}: every ballot decrypts`, async () => { eq(unreadable, []); return openings.length; });
  if (poll === approval) {
    await refused('a wrong opening', 'does not match', () => outsider.write(id, 'open_ballots', B.openValues(poll.id, [{ ...openings[0], choices: [0n, 0n, 0n] }])));
  }
  await ok(`${poll.kind}: opened and counted`, async () => {
    const reply = await outsider.write(id, 'open_ballots', B.openValues(poll.id, openings));
    const p = await outsider.read(id, 'get_poll', { poll_id: poll.id });
    eq({ totals: p.totals, counted: p.counted, spoiled: p.spoiled }, expect);
    const mine = B.countOpenings(poll, openings);
    eq(mine.totals.map(String), expect.totals, 'device count');
    return { reply, totals: p.totals, spoiled: p.spoiled };
  });
  await ok(`${poll.kind}: opening a ballot again changes nothing`, async () => { eq(await outsider.write(id, 'open_ballots', B.openValues(poll.id, [openings[0]])), ['0', '0']); eq((await outsider.read(id, 'get_poll', { poll_id: poll.id })).totals, expect.totals); });
  await ok(`${poll.kind}: any reader counts again from the ledger, proofs included, and agrees; a changed total or proof does not`, async () => {
    const all = B.castBallotsOf(await outsider.read(id, 'get_ballots', { poll_id: poll.id, first: 1, limit: 100 }));
    const reported = { totals: expect.totals.map(BigInt), counted: Number(expect.counted), spoiled: Number(expect.spoiled) };
    const check = { root: roll.root, verificationKey: VERIFICATION_KEY };
    eq(await B.recount(poll, all, signature, reported, check), { agrees: true, ballots: all.length });
    eq((await B.recount(poll, all, signature, { ...reported, totals: reported.totals.map((v, i) => (i === 0 ? v + 1n : v)) }, check)).agrees, false);
    const bent = all.map((b, i) => (i === 0 ? { ...b, points: [b.points[1], b.points[0], ...b.points.slice(2)] } : b));
    eq((await B.recount(poll, bent, signature, reported, check)).agrees, false);
    eq((await B.recount(poll, [...all, all[0]], signature, reported, check)).agrees, false);
    // A ballot that could be opened, left sealed and out of the count: the totals without it do not pass either.
    const kept = all.map((b, i) => (i === 0 ? { ...b, state: 0 } : b));
    const without = B.countOpenings(poll, openings.filter((o) => o.number !== all[0].number));
    eq((await B.recount(poll, kept, signature, without, check)).agrees, false);
  });
}

console.log('-- a large roll, written as the app writes it');
// The app writes a roll forty keys at a time (ROLL_BATCH in services/contracts/secretBallot.ts).
const big = await org.deploy({ name: CONTRACT, ...compiled, constructor: { title_: 'Large ballot', subject_: '0x' + 'cd'.repeat(32) }, source });
const many = Array.from({ length: 45 }, () => B.voterIdentityFor(B.newVoterSecret(), GROUP));
await ok('forty keys go on the roll in one write, then five more, and the root matches the device\'s', async () => {
  await org.write(big, 'add_voters', keysOf(many.slice(0, 40)));
  eq(await org.write(big, 'add_voters', keysOf(many.slice(40))), B.rollOf(many.map(B.commitmentOf)).root.toString());
  eq((await org.read(big, 'get_roll_commitments')).length, 45);
});
await refused('the key of the secret everyone knows (the point 0, 1) goes on no roll', 'Not an identity key', () => org.write(big, 'add_voters', { key_xs: ['0'], key_ys: ['1'] }));

console.log('-- a vote of 150 ballots, read back by a reader who signs nothing (a few minutes: 150 proofs)');
// The node gives an unsigned read a tenth of the gas of a signed one, so a page that is too long fails.
// The page size is the app's own (ledgerBallots), and five options make a ballot of a usual size.
const PAGE = Number(readFileSync(new URL('../../src/services/contracts/secretBallot.ts', import.meta.url), 'utf8').match(/^const PAGE_SIZE = (\d+);/m)?.[1]);
const crowd = await org.deploy({ name: CONTRACT, ...compiled, constructor: { title_: 'Full ballot', subject_: '0x' + 'ef'.repeat(32) }, source });
await org.setPublic(crowd, true); // as the app deploys a ballot
await guestJoin(box, org, crowd);
const unsigned = (method, values) => Ibc.publicRead(org.url, org.agent, crowd, method, values);
const voters = Array.from({ length: 150 }, () => B.voterIdentityFor(B.newVoterSecret(), GROUP));
for (let i = 0; i < voters.length; i += 40) await org.write(crowd, 'add_voters', keysOf(voters.slice(i, i + 40)));
const crowdRoll = B.rollOf(voters.map(B.commitmentOf));
const crowdCloses = now() + 3600;
const crowdId = Number(await org.write(crowd, 'open_poll', { question: 'Which proposals?', kind: 'approval', labels: ['1', '2', '3', '4', '5'], credits: 0, min_roll: 3, times: [crowdCloses, crowdCloses + 7200], timelock: JSON.stringify({ ...timelock, round: B.firstRoundFrom(chain, crowdCloses + MARGIN) }) }));
const crowdPoll = B.pollOf(crowdId, await org.read(crowd, 'get_poll', { poll_id: crowdId }));
const commitments = [];
await ok('150 ballots go in', async () => {
  for (const identity of voters) {
    const made = await makeWith(identity, crowdRoll, crowdPoll, [1, 0, 1, 0, 1]);
    await box.write(crowd, 'cast', B.castValues(made.ballot));
    commitments.push(B.toHex(made.ballot.commitment));
  }
  return commitments.length;
});
await ok(`every ballot comes back in order, in pages of ${PAGE} (the app's page size)`, async () => {
  if (!PAGE) throw new Error('PAGE_SIZE not found in secretBallot.ts');
  eq(commitments.length, 150, 'ballots that went in');
  const all = [];
  for (let first = 1; ; first += PAGE) {
    const page = await unsigned('get_ballots', { poll_id: crowdId, first, limit: PAGE });
    all.push(...B.castBallotsOf(page, first));
    if (page.length < PAGE) break;
  }
  eq(all.map((b) => b.number), commitments.map((_, i) => i + 1));
  eq(all.map((b) => B.toHex(b.commitment)), commitments);
  return { ballots: all.length };
});
await ok('and the whole vote comes back in the one unsigned read a voter\'s page makes', async () => {
  const v = await unsigned('get_vote', { poll_id: crowdId });
  eq([v.commitments.length, v.ballots.length], [150, 150]);
});

await B.shutdownProver();
finish(org, outsider, helper, box);
