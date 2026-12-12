// SecretBallot.sol on a real node: a roll, two polls, ballots handed in by an
// agent that is not a voter, the count, and everything the contract must refuse.
// Needs the Semaphore files: node tools/ballot-box/fetch-artifacts.mjs
import { agent, ok, refused, eq, finish } from './lib.mjs';
import { ARTIFACTS, CONTRACT, ballotSource } from '../ballot-box/source.mjs';
import * as B from '../../src/services/ballot/index.ts';

console.log('SecretBallot');
const source = await ballotSource();
async function guestJoin(ibc, host, contract) {
  const done = new Promise((resolve) => { const off = ibc.onEvent((e) => { if (e.action === 'join_contract') { off(); resolve(e); } }); });
  await ibc.join(contract, host.url, host.agent, { source, guest: true });
  return done;
}

const org = await agent();
const compiled = await org.compile(source, CONTRACT);
await ok('compiles on the node', async () => ({ init_code_bytes: compiled.code.length / 2 - 1 }));
const id = await ok('deploys (root, verifier and Poseidon in one agreement)', () => org.deploy({ name: CONTRACT, ...compiled, constructor: { title_: 'Pilot ballot', open_to_all: false }, source }));

const voters = [await agent(), await agent(), await agent(), await agent()];
const outsider = await agent();
const box = await agent(); // the ballot box: joins as a guest, is on no roll
for (const p of [...voters, outsider, box]) await guestJoin(p, org, id);

// Each voter's device: one secret, one identity for this contract.
const identities = voters.map(() => B.voterIdentityFor(B.newVoterSecret(), id));

console.log('-- the roll');
await refused('only the organizer admits', 'Only the organizer', () => voters[0].write(id, 'admit', { agents: [voters[0].agent] }));
await ok('organizer admits four voters', () => org.write(id, 'admit', { agents: voters.map((v) => v.agent) }));
await refused('an outsider cannot enrol', 'not admitted', () => outsider.write(id, 'enroll', { commitment: '5' }));
await refused('a poll before the roll is closed', 'Close the roll', () => org.write(id, 'open_poll', { question: 'q', kind: 'approval', options: 2, credits: 0, closes_at: 9999999999, opening_ends_at: 99999999999, timelock: '{}', salt: 1 }));
await ok('the contract\'s Merkle root matches the device\'s after every enrolment', async () => {
  for (let i = 0; i < 3; i++) {
    const root = await voters[i].write(id, 'enroll', { commitment: B.commitmentOf(identities[i]).toString() });
    eq(root, B.rollOf(identities.slice(0, i + 1).map(B.commitmentOf)).root.toString(), `root after ${i + 1}`);
  }
});
await refused('enrolling twice', 'already on the roll', () => voters[0].write(id, 'enroll', { commitment: '7' }));
await refused('a commitment outside the field', 'Invalid commitment', () => voters[3].write(id, 'enroll', { commitment: '21888242871839275222246405745257275088548364400416034343698204186575808495617' }));
await refused('someone else\'s commitment', 'already on the roll', () => voters[3].write(id, 'enroll', { commitment: B.commitmentOf(identities[0]).toString() }));
await refused('only the organizer closes the roll', 'Only the organizer', () => voters[0].write(id, 'close_roll'));
await ok('organizer closes the roll', () => org.write(id, 'close_roll'));
await refused('enrolling after the close (voter 4 stays off)', 'The roll is closed', () => voters[3].write(id, 'enroll', { commitment: B.commitmentOf(identities[3]).toString() }));
const [members, commitments] = await box.read(id, 'get_roll_members');
const roll = B.rollOf(commitments.map(BigInt));
await ok('the roll reads back', async () => { eq(members, voters.slice(0, 3).map((v) => v.agent)); const r = await box.read(id, 'get_roll'); eq(r.root, roll.root.toString()); eq(r.closed, true); return { size: r.size, depth: r.depth }; });

// Two boxes, both needed: the beacon ballots are sealed to.
const now = () => Math.floor(Date.now() / 1000);
const schedule = { genesis_time: now() - 60, period: 3 };
const secrets = [B.newBoxSecret(), B.newBoxSecret()];
const shares = secrets.map((s) => B.boxShareOf(s, schedule));
const chain = B.beaconOf(shares, schedule);
const OPEN_FOR = Number(process.env.BALLOT_OPEN_SECONDS ?? 45);
const MARGIN = 5; // a real poll keeps the device's default, 60 s
const closes = now() + OPEN_FOR;
const timelock = { kind: 'boxes', chain, round: B.firstRoundFrom(chain, closes + MARGIN), sources: shares.map((share, i) => ({ url: `http://box-${i + 1}.invalid`, share })) };
// What the voters' devices were told to accept: this beacon and no other.
const rules = { trustedBeacons: [chain.hash], margin: MARGIN };

console.log('-- polls');
const openPoll = (who, over = {}) => who.write(id, 'open_poll', { question: 'Which proposals?', kind: 'approval', options: 3, credits: 0, closes_at: closes, opening_ends_at: closes + 7200, timelock: JSON.stringify(timelock), salt: '0x' + Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex'), ...over });
await refused('only the organizer opens a poll', 'Only the organizer', () => openPoll(voters[0]));
await refused('unknown kind', 'Unknown kind', () => openPoll(org, { kind: 'ranked' }));
await refused('a close in the past', 'in the future', () => openPoll(org, { closes_at: 1 }));
await refused('quadratic without credits', 'needs 1 to 1,000,000 credits', () => openPoll(org, { kind: 'quadratic' }));
const approvalId = Number(await ok('approval poll opens', () => openPoll(org)));
const quadraticId = Number(await ok('quadratic poll opens (100 credits)', () => openPoll(org, { kind: 'quadratic', credits: 100, question: 'How strongly?' })));
const approval = B.pollOf(approvalId, await box.read(id, 'get_poll', { poll_id: approvalId }));
const quadratic = B.pollOf(quadraticId, await box.read(id, 'get_poll', { poll_id: quadraticId }));
await ok('two polls have different scopes', async () => { if (approval.scope === quadratic.scope) throw new Error('same scope'); });

console.log('-- ballots (handed in by the box, never by the voter)');
const make = (i, poll, choices) => B.makeBallot({ identity: identities[i], roll, poll, choices: choices.map(BigInt), artifacts: ARTIFACTS, rules, singleThread: true });
const cast = (who, ballot) => who.write(id, 'cast', B.castValues(ballot));
const a0 = await make(0, approval, [1, 0, 1]);
const started = Date.now();
await ok('the box hands in voter 1\'s approval ballot', async () => { const n = await cast(box, a0.ballot); return { ballot_number: n, ms: Date.now() - started }; });
await refused('the same ballot again', 'already voted', () => cast(box, a0.ballot));
await refused('a second ballot from the same voter', 'already voted', async () => cast(box, (await make(0, approval, [0, 1, 0])).ballot));
await ok('the receipt: the voter finds their ballot by its nullifier', async () => eq(await voters[0].read(id, 'ballot_of', { poll_id: approvalId, nullifier: a0.receipt.nullifier.toString() }), ['1', B.toHex(a0.ballot.commitment)]));
await ok('no receipt for a nullifier that did not vote', async () => eq((await voters[0].read(id, 'ballot_of', { poll_id: approvalId, nullifier: '12345' }))[0], '0'));
const a1 = await make(1, approval, [1, 1, 0]);
await refused('a box swaps the sealed choices', 'Invalid proof', () => cast(box, { ...a1.ballot, sealed_choices: a0.ballot.sealed_choices }));
await refused('a box swaps the commitment', 'Invalid proof', () => cast(box, { ...a1.ballot, commitment: a0.ballot.commitment }));
await refused('a ballot moved to the other poll', 'Invalid proof', () => cast(box, { ...a1.ballot, poll_id: quadraticId }));
await refused('a nullifier outside the field (the same one again, shifted)', 'Invalid nullifier', () => cast(box, { ...a0.ballot, nullifier: a0.ballot.nullifier + 21888242871839275222246405745257275088548364400416034343698204186575808495617n }));
await refused('someone who is not on the roll', 'Invalid proof', async () => {
  const stranger = B.voterIdentityFor(B.newVoterSecret(), id);
  const fake = B.rollOf([...commitments.map(BigInt), B.commitmentOf(stranger)]);
  return cast(box, (await B.makeBallot({ identity: stranger, roll: fake, poll: approval, choices: [1n, 1n, 1n], artifacts: ARTIFACTS, rules, singleThread: true })).ballot);
});
await ok('voter 2\'s ballot goes in, sent by another voter\'s agent', () => cast(voters[2], a1.ballot));
await ok('voter 1 votes in the quadratic poll with the same identity', async () => cast(box, (await make(0, quadratic, [6, 8, 0])).ballot));
await ok('voter 2: 10 votes on one option', async () => cast(box, (await make(1, quadratic, [0, 0, 10])).ballot));
// A voter who breaks the rules on purpose: the device refuses, so build the ballot by hand.
await ok('the device refuses an over-budget ballot', async () => { try { await make(2, quadratic, [9, 9, 0]); } catch (e) { return eq(e.code, 'invalid-choices'); } throw new Error('made it'); });
const cheat = await B.makeBallot({ identity: identities[2], roll, poll: { ...quadratic, credits: 1000 }, choices: [9n, 9n, 0n], artifacts: ARTIFACTS, rules, singleThread: true });
await ok('voter 3 hands in an over-budget ballot anyway (sealed, so nobody can tell yet)', () => cast(box, cheat.ballot));
await refused('opening before the close', 'still open', () => box.write(id, 'open_ballots', B.openValues(approvalId, [{ number: 1, choices: a0.receipt.choices, salt: a0.receipt.salt }])));
await ok('before the close the contract shows no totals', async () => { const p = await box.read(id, 'get_poll', { poll_id: approvalId }); eq(p.totals, ['0', '0', '0']); eq(p.cast, '2'); });
await ok('one box alone cannot produce the round', async () => eq(B.checkRoundSignature(chain, timelock.round, B.signRoundShare(secrets[0], timelock.round)), false));

console.log(`-- the close (waiting ${Math.max(0, B.opensAt(approval) - now())} s for the round)`);
await new Promise((r) => setTimeout(r, Math.max(0, B.opensAt(approval) - now() + 2) * 1000));
const late = await B.makeBallot({ identity: identities[2], roll, poll: approval, choices: [1n, 1n, 1n], artifacts: ARTIFACTS, rules, singleThread: true, now: 0 });
await refused('a ballot after the close', 'The poll is closed', () => cast(box, late.ballot));
const parts = secrets.map((s) => B.signRoundShare(s, timelock.round));
const signature = await ok('both boxes sign the round; the parts add up to the beacon\'s signature', async () => { const s = B.combineRoundShares(parts); eq(B.checkRoundSignature(chain, timelock.round, s), true); return s; });

console.log('-- the count (by an agent that is neither organizer nor voter)');
for (const [poll, expect] of [[approval, { totals: ['2', '1', '1'], counted: '2', spoiled: '0' }], [quadratic, { totals: ['6', '8', '10'], counted: '2', spoiled: '1' }]]) {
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
