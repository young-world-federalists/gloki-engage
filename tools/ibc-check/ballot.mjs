// SecretBallot.sol on a real node: a roll, two polls, ballots handed in by an
// agent that is not a voter, the count, and everything the contract must refuse.
import { agent, ok, refused, eq, finish } from './lib.mjs';
import { ARTIFACTS, CONTRACT, ballotSource } from '../ballot-box/source.mjs';
import * as B from '../../src/services/ballot/index.ts';
import { newTestBeacon } from '../../src/services/ballot/testBeacon.ts';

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
const id = await ok('deploys (root, verifier and Poseidon in one agreement)', () => org.deploy({ name: CONTRACT, ...compiled, constructor: { title_: 'Pilot ballot', subject_: '0x' + 'ab'.repeat(32), open_to_all: false }, source }));

const voters = [await agent(), await agent(), await agent(), await agent()];
const outsider = await agent();
const latecomer = await agent(); // admitted, and comes for a ballot paper after voting has opened
const box = await agent(); // the ballot box: joins as a guest, is on no roll
for (const p of [...voters, outsider, latecomer, box]) await guestJoin(p, org, id);
await ok('no one joins a ballot as a partner', async () => eq((await join(await agent(), org, id, false)).reply, false));

// Each voter's device: one secret, one identity for this contract.
const identities = voters.map(() => B.voterIdentityFor(B.newVoterSecret(), id));
const everyone = [...voters, latecomer];

console.log('-- the roll');
await refused('only the organizer admits', 'Only the organizer', () => voters[0].write(id, 'admit', { agents: [voters[0].agent] }));
await ok('organizer admits five voters', () => org.write(id, 'admit', { agents: everyone.map((v) => v.agent) }));
await refused('an outsider cannot enrol', 'not admitted', () => outsider.write(id, 'enroll', B.enrolValues(B.voterIdentityFor(B.newVoterSecret(), id))));
await ok('get_admitted lists the five, once each', async () => { await org.write(id, 'admit', { agents: [voters[0].agent] }); eq(await org.read(id, 'get_admitted'), everyone.map((v) => v.agent)); });
await ok('the contract\'s Merkle root matches the device\'s after every enrolment', async () => {
  for (let i = 0; i < 3; i++) {
    const root = await voters[i].write(id, 'enroll', B.enrolValues(identities[i]));
    eq(root, B.rollOf(identities.slice(0, i + 1).map(B.commitmentOf)).root.toString(), `root after ${i + 1}`);
  }
});
await refused('enrolling twice', 'already on the roll', () => voters[0].write(id, 'enroll', B.enrolValues(B.voterIdentityFor(B.newVoterSecret(), id))));
await refused('a key outside the field', 'Not an identity key', () => voters[3].write(id, 'enroll', { key_x: '21888242871839275222246405745257275088548364400416034343698204186575808495617', key_y: '1' }));
// One enrolment must be one identity. The circuit hashes leaves and inner nodes alike, so two
// commitments offered as a "key" would hash to the root of a small tree of identities.
await refused('two commitments passed off as a key', 'Not an identity key', () => voters[3].write(id, 'enroll', { key_x: B.commitmentOf(identities[0]).toString(), key_y: B.commitmentOf(identities[1]).toString() }));
await refused('someone else\'s key', 'already on the roll', () => voters[3].write(id, 'enroll', B.enrolValues(identities[0])));
const [members, commitments] = await box.read(id, 'get_roll_members');
const roll3 = B.rollOf(commitments.map(BigInt));
await ok('the roll reads back', async () => { eq(members, voters.slice(0, 3).map((v) => v.agent)); const r = await box.read(id, 'get_roll'); eq(r.root, roll3.root.toString()); eq(await box.read(id, 'subject'), '0x' + 'ab'.repeat(32)); return { size: r.size, depth: r.depth }; });

// The beacon ballots are sealed to: here a stand-in with one key, in drand's
// format. (ballot-box.mjs runs the same vote on real drand daemons.)
const now = () => Math.floor(Date.now() / 1000);
const until = (time) => new Promise((r) => setTimeout(r, Math.max(0, time - Date.now() / 1000) * 1000));
const beacon = newTestBeacon({ genesis_time: now() - 60, period: 3 });
const { chain } = beacon;
const OPEN_FOR = Number(process.env.BALLOT_OPEN_SECONDS ?? 100);
const MARGIN = 5; // a real poll keeps the device's default, 60 s
// Three polls on one roll. "Later?" asks for four voters and its time comes first, while the roll
// holds three: it opens when the fourth enrols. The other two open at `opens`.
const sooner = now() + 6;
const opens = now() + 45;
const closes = now() + OPEN_FOR;
const boxes = ['http://box-1.invalid', 'http://box-2.invalid'];
const timelock = { chain, round: B.firstRoundFrom(chain, closes + MARGIN), sources: boxes, boxes };
// What the voters' devices were told to accept: this beacon and no other.
const rules = { trustedBeacons: [chain.hash], margin: MARGIN };

console.log('-- polls');
const openPoll = (who, over = {}) => who.write(id, 'open_poll', { question: 'Which proposals?', kind: 'approval', labels: ['4', '7', '9'], credits: 0, min_roll: 3, times: [opens, closes, closes + 7200], timelock: JSON.stringify(timelock), salt: '0x' + Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'), ...over });
await refused('only the organizer opens a poll', 'Only the organizer', () => openPoll(voters[0]));
await refused('unknown kind', 'Unknown kind', () => openPoll(org, { kind: 'ranked' }));
await refused('a close in the past', 'in the future', () => openPoll(org, { times: [0, 1, 2] }));
await refused('voting that would open at the close', 'open before the close', () => openPoll(org, { times: [closes, closes, closes + 7200] }));
await refused('quadratic without credits', 'needs 1 to 1,000,000 credits', () => openPoll(org, { kind: 'quadratic' }));
await refused('a poll that would let a lone voter be picked out', 'at least three voters', () => openPoll(org, { min_roll: 2 }));
await refused('no options', 'Invalid number of options', () => openPoll(org, { labels: [] }));
await refused('a label of 65 bytes', 'label is too long', () => openPoll(org, { labels: ['x'.repeat(65), 'b'] }));
const approvalId = Number(await ok('approval poll opens', () => openPoll(org)));
const quadraticId = Number(await ok('quadratic poll opens (100 credits)', () => openPoll(org, { kind: 'quadratic', credits: 100, question: 'How strongly?' })));
const wideId = Number(await ok('a poll that asks for a roll of four is set up while the roll holds three', () => openPoll(org, { min_roll: 4, question: 'Later?', times: [sooner, closes, closes + 7200] })));
const approval = B.pollOf(approvalId, await box.read(id, 'get_poll', { poll_id: approvalId }));
const quadratic = B.pollOf(quadraticId, await box.read(id, 'get_poll', { poll_id: quadraticId }));
const wide = B.pollOf(wideId, await box.read(id, 'get_poll', { poll_id: wideId }));
await ok('a poll reads back with its labels, its smallest roll and its time for voting', async () => { eq(approval.labels, ['4', '7', '9']); eq([approval.options, approval.min_roll, wide.min_roll], [3, 3, 4]); eq([approval.voting_opens_at, wide.voting_opens_at, approval.closes_at], [opens, sooner, closes]); });
await ok('two polls have different scopes', async () => { if (approval.scope === quadratic.scope) throw new Error('same scope'); });

console.log('-- ballot papers first, then voting');
// A device makes a ballot only once voting has opened; these are made as a device with a fast clock would (`now`).
const makeWith = (i, roll, poll, choices) => B.makeBallot({ identity: identities[i], roll, poll, choices: choices.map(BigInt), artifacts: ARTIFACTS, rules, singleThread: true, now: poll.voting_opens_at });
const cast = (who, ballot) => who.write(id, 'cast', B.castValues(ballot));
await ok('the device refuses to make a ballot before voting opens', async () => { try { await B.makeBallot({ identity: identities[0], roll: roll3, poll: approval, choices: [1n, 0n, 1n], artifacts: ARTIFACTS, rules, singleThread: true }); } catch (e) { return eq(e.code, 'poll-not-open'); } throw new Error('made it'); });
const early = await makeWith(0, roll3, { ...wide, min_roll: 2 }, [1, 0, 0]);
await refused('a ballot handed in before the poll\'s time', 'not opened yet', () => cast(box, early.ballot));
await until(sooner + 2);
await refused('the time has come, but the roll holds three of the four voters the poll asks for', 'Too few voters', () => cast(box, early.ballot));
await ok('the device refuses to make that ballot in the first place', async () => { try { await B.makeBallot({ identity: identities[0], roll: roll3, poll: wide, choices: [1n, 0n, 0n], artifacts: ARTIFACTS, rules, singleThread: true }); } catch (e) { return eq(e.code, 'roll-too-small'); } throw new Error('made it'); });
await ok('voter 4 still gets on the roll: no poll is open yet. The roll has a new root, and "Later?" is open', async () => eq(await voters[3].write(id, 'enroll', B.enrolValues(identities[3])), B.rollOf(identities.map(B.commitmentOf)).root.toString()));
const roll = B.rollOf((await box.read(id, 'get_roll_members'))[1].map(BigInt));
await refused('with voting open the roll takes no one new', 'the roll is closed', () => latecomer.write(id, 'enroll', B.enrolValues(B.voterIdentityFor(B.newVoterSecret(), id))));
await refused('a ballot made for the roll of three is not taken: every ballot names the one roll', 'Unknown roll', () => cast(box, early.ballot));
await ok('voter 4 votes in "Later?"', async () => cast(box, (await makeWith(3, roll, wide, [1, 0, 0])).ballot));
await ok('voter 1 votes there too', async () => cast(box, (await makeWith(0, roll, wide, [1, 1, 0])).ballot));

console.log('-- ballots (handed in by the box, never by the voter)');
const make = (i, poll, choices) => makeWith(i, roll, poll, choices);
const a0 = await make(0, approval, [1, 0, 1]);
const a1 = await make(1, approval, [1, 1, 0]);
if (now() < opens - 2) await refused('the other polls have not opened: a ballot waits', 'not opened yet', () => cast(box, a0.ballot));
await until(opens + 2);
const started = Date.now();
await ok('the box hands in voter 1\'s approval ballot', async () => { const n = await cast(box, a0.ballot); return { ballot_number: n, ms: Date.now() - started }; });
await refused('the same ballot again', 'already voted', () => cast(box, a0.ballot));
await refused('a second ballot from the same voter', 'already voted', async () => cast(box, (await make(0, approval, [0, 1, 0])).ballot));
await ok('the receipt: the voter finds their ballot by its nullifier', async () => eq(await voters[0].read(id, 'ballot_of', { poll_id: approvalId, nullifier: a0.receipt.nullifier.toString() }), ['1', B.toHex(a0.ballot.commitment)]));
await ok('get_vote gives a voter\'s page everything in one read, and the ballot by its commitment alone', async () => {
  const v = await outsider.read(id, 'get_vote', { poll_id: approvalId });
  eq(v.subject, await outsider.read(id, 'subject'));
  eq([v.voters, v.commitments], await outsider.read(id, 'get_roll_members'));
  eq(v.admitted, everyone.map((x) => x.agent));
  eq([v.poll.question, v.poll.cast, v.poll.labels, v.poll.voting_opens_at], ['Which proposals?', '1', ['4', '7', '9'], String(opens)]);
  eq(v.ballots, [B.toHex(a0.ballot.commitment)]);
});
await refused('get_vote for a poll the ballot does not hold', 'Unknown poll', () => outsider.read(id, 'get_vote', { poll_id: 99 }));
await ok('no receipt for a nullifier that did not vote', async () => eq((await voters[0].read(id, 'ballot_of', { poll_id: approvalId, nullifier: '12345' }))[0], '0'));
await refused('a box swaps the sealed choices', 'Invalid proof', () => cast(box, { ...a1.ballot, sealed_choices: a0.ballot.sealed_choices }));
await refused('a box swaps the commitment', 'Invalid proof', () => cast(box, { ...a1.ballot, commitment: a0.ballot.commitment }));
await refused('a ballot moved to the other poll', 'Invalid proof', () => cast(box, { ...a1.ballot, poll_id: quadraticId }));
await refused('a nullifier outside the field (the same one again, shifted)', 'Invalid nullifier', () => cast(box, { ...a0.ballot, nullifier: a0.ballot.nullifier + 21888242871839275222246405745257275088548364400416034343698204186575808495617n }));
const stranger = B.voterIdentityFor(B.newVoterSecret(), id);
const fakeRoll = B.rollOf([...identities.map(B.commitmentOf), B.commitmentOf(stranger)]);
const strangers = await B.makeBallot({ identity: stranger, roll: fakeRoll, poll: approval, choices: [1n, 1n, 1n], artifacts: ARTIFACTS, rules, singleThread: true });
await refused('someone who is not on the roll, with a roll of their own making', 'Unknown roll', () => cast(box, strangers.ballot));
await refused('the same, naming the real roll', 'Invalid proof', () => cast(box, { ...strangers.ballot, root: roll.root }));
await refused('the latecomer still gets no ballot paper', 'the roll is closed', () => latecomer.write(id, 'enroll', B.enrolValues(B.voterIdentityFor(B.newVoterSecret(), id))));
await ok('voter 2\'s ballot goes in, sent by another voter\'s agent', () => cast(voters[2], a1.ballot));
await ok('voter 1 votes in the quadratic poll with the same identity', async () => cast(box, (await make(0, quadratic, [6, 8, 0])).ballot));
await ok('voter 2: 10 votes on one option', async () => cast(box, (await make(1, quadratic, [0, 0, 10])).ballot));
// A voter who breaks the rules on purpose: the device refuses, so build the ballot by hand.
await ok('the device refuses an over-budget ballot', async () => { try { await make(2, quadratic, [9, 9, 0]); } catch (e) { return eq(e.code, 'invalid-choices'); } throw new Error('made it'); });
const cheat = await makeWith(2, roll, { ...quadratic, credits: 1000 }, [9, 9, 0]);
await ok('voter 3 hands in an over-budget ballot anyway (sealed, so nobody can tell yet)', () => cast(box, cheat.ballot));
await refused('opening before the close', 'still open', () => box.write(id, 'open_ballots', B.openValues(approvalId, [{ number: 1, choices: a0.receipt.choices, salt: a0.receipt.salt }])));
await ok('before the close the contract shows no totals', async () => { const p = await box.read(id, 'get_poll', { poll_id: approvalId }); eq(p.totals, ['0', '0', '0']); eq(p.cast, '2'); });

console.log(`-- the close (waiting ${Math.max(0, B.opensAt(approval) - now())} s for the round)`);
await new Promise((r) => setTimeout(r, Math.max(0, B.opensAt(approval) - now() + 2) * 1000));
const late = await makeWith(2, roll, approval, [1, 1, 1]);
await refused('a ballot after the close', 'The poll is closed', () => cast(box, late.ballot));
await ok('after the close the roll takes people again: the latecomer gets a ballot paper for a later poll', () => latecomer.write(id, 'enroll', B.enrolValues(B.voterIdentityFor(B.newVoterSecret(), id))));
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
}

await B.shutdownProver();
finish(org, ...voters, outsider, box);
