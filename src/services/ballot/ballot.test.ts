import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { ballotMessage, choicesProblem, decodeBallotCode, encodeBallotCode, makeBallot, opensAt } from './ballot.ts';
import { castBallotsOf, castValues, openValues, pollOf } from './contractValues.ts';
import { fromUtf8, toBase64Url, toHex, utf8 } from './encoding.ts';
import { commitmentOf, newVoterSecret, voterIdentityFor } from './identity.ts';
import { shutdownProver, verifyMembership } from './proof.ts';
import { rollOf } from './roll.ts';
import { countOpenings, openBallots } from './tally.ts';
import { artifacts, failsWith, pollWith, testNetwork, verificationKey, WHILE_OPEN } from './testSupport.ts';

after(shutdownProver);

const CONTRACT = '0x' + 'c0'.repeat(32);
const voters = Array.from({ length: 5 }, () => voterIdentityFor(newVoterSecret(), CONTRACT));
const roll = rollOf(voters.map(commitmentOf));
const boxes = testNetwork();
const poll = pollWith(boxes.timelock);
const make = (voter: number, choices: bigint[], over = poll) =>
  makeBallot({ identity: voters[voter], roll, poll: over, choices, artifacts, rules: boxes.rules, now: WHILE_OPEN, singleThread: true });
const check = (b: Awaited<ReturnType<typeof make>>['ballot'], over: Partial<Parameters<typeof verifyMembership>[1]> = {}) =>
  verifyMembership(verificationKey, {
    root: roll.root,
    nullifier: b.nullifier,
    points: b.points,
    message: ballotMessage(b.commitment, b.sealed_choices),
    scope: poll.scope,
    ...over,
  });

test('an identity is derived from the device secret and the contract, and differs per contract', async () => {
  const secret = newVoterSecret();
  assert.equal(commitmentOf(voterIdentityFor(secret, CONTRACT)), commitmentOf(voterIdentityFor(secret, CONTRACT.toUpperCase().replace('0X', '0x'))));
  assert.notEqual(commitmentOf(voterIdentityFor(secret, CONTRACT)), commitmentOf(voterIdentityFor(secret, '0x' + 'c1'.repeat(32))));
  assert.notEqual(commitmentOf(voterIdentityFor(secret, CONTRACT)), commitmentOf(voterIdentityFor(newVoterSecret(), CONTRACT)));
  await failsWith('invalid-argument', () => voterIdentityFor(secret.subarray(1), CONTRACT));
  await failsWith('invalid-argument', () => voterIdentityFor(secret, ''));
});

test('the poll\'s rules, as the contract counts them', () => {
  const approval = { kind: 'approval' as const, options: 3, credits: 0 };
  assert.equal(choicesProblem(approval, [1n, 0n, 1n]), null);
  assert.equal(choicesProblem(approval, [0n, 0n, 0n]), null);
  assert.ok(choicesProblem(approval, [2n, 0n, 0n]));
  assert.ok(choicesProblem(approval, [1n, 0n]));
  assert.ok(choicesProblem(approval, [1n, 0n, -1n]));
  const quadratic = { kind: 'quadratic' as const, options: 3, credits: 100 };
  assert.equal(choicesProblem(quadratic, [6n, 8n, 0n]), null);
  assert.equal(choicesProblem(quadratic, [10n, 0n, 0n]), null);
  assert.ok(choicesProblem(quadratic, [6n, 8n, 1n]));
  assert.ok(choicesProblem(quadratic, [11n, 0n, 0n]));
});

test('a ballot proves membership without naming the member, and is bound to its commitment, its sealed text and its poll', async () => {
  const { ballot, receipt } = await make(2, [1n, 0n, 1n]);
  assert.equal(await check(ballot), true);
  assert.equal(await check(ballot, { message: ballotMessage(ballot.commitment, utf8('other sealed text')) }), false);
  assert.equal(await check(ballot, { scope: poll.scope + 1n }), false);
  assert.equal(await check(ballot, { nullifier: ballot.nullifier + 1n }), false);
  assert.equal(await check(ballot, { root: rollOf(voters.slice(0, 4).map(commitmentOf)).root }), false);
  assert.equal(receipt.nullifier, ballot.nullifier);
  assert.equal(opensAt(poll), boxes.chain.genesis_time + 9 * boxes.chain.period);
  // Nothing in the ballot is a commitment on the roll.
  const text = JSON.stringify(castValues(ballot));
  for (const voter of voters) assert.equal(text.includes(commitmentOf(voter).toString()), false);
});

test('making a ballot asks for no large memory: a vote makes three proofs, and Chrome on Linux ends a tab at 8 GB', async () => {
  const Real = WebAssembly.Memory;
  let largest = 0;
  WebAssembly.Memory = class extends Real {
    constructor(descriptor: WebAssembly.MemoryDescriptor) {
      largest = Math.max(largest, descriptor.initial);
      super(descriptor);
    }
  };
  try {
    const { ballot } = await make(1, [0n, 1n, 0n]);
    assert.equal(await check(ballot), true);
  } finally {
    WebAssembly.Memory = Real;
  }
  // Pages of 64 KB. Left alone, snarkjs asks for 32767 of them (2 GB) for each proof.
  assert.ok(largest <= 1024, `a proof asked for ${largest} pages of memory at once`);
});

test('one voter has one nullifier per poll: the same in a second ballot, different in another poll', async () => {
  const first = await make(0, [1n, 1n, 1n]);
  const second = await make(0, [0n, 0n, 0n]);
  const elsewhere = await make(0, [1n, 1n, 1n], pollWith(boxes.timelock, { id: 2, scope: 987654321n }));
  const neighbour = await make(1, [1n, 1n, 1n]);
  assert.equal(first.ballot.nullifier, second.ballot.nullifier);
  assert.notEqual(first.ballot.nullifier, elsewhere.ballot.nullifier);
  assert.notEqual(first.ballot.nullifier, neighbour.ballot.nullifier);
  assert.notDeepEqual(first.ballot.commitment, second.ballot.commitment);
});

test('a device refuses to make a ballot it knows is no good', async () => {
  await failsWith('invalid-choices', () => make(0, [2n, 0n, 0n]));
  await failsWith('poll-closed', () => makeBallot({ identity: voters[0], roll, poll, choices: [1n, 0n, 0n], artifacts, rules: boxes.rules, singleThread: true }));
  await failsWith('unsafe-timelock', () => make(0, [1n, 0n, 0n], pollWith(boxes.timelock, { closes_at: opensAt(poll) - 59 })));
  await failsWith('unsafe-timelock', () => make(0, [1n, 0n, 0n], pollWith(boxes.timelock, { opening_ends_at: opensAt(poll) + 60 })));
  await failsWith('unsafe-timelock', () => make(0, [1n, 0n, 0n], pollWith(testNetwork().timelock)));
  // Too few voters on the roll yet: a ballot would say too much about who cast it.
  await failsWith('roll-too-small', () => make(0, [1n, 0n, 0n], pollWith(boxes.timelock, { min_roll: 6 })));
  await make(0, [1n, 0n, 0n], pollWith(boxes.timelock, { min_roll: 5 }));
  const stranger = voterIdentityFor(newVoterSecret(), CONTRACT);
  await failsWith('not-on-roll', () => makeBallot({ identity: stranger, roll, poll, choices: [1n, 0n, 0n], artifacts, rules: boxes.rules, now: WHILE_OPEN, singleThread: true }));
});

test('a ballot code carries the whole ballot and nothing else, and survives a wrapped paste', async () => {
  const { ballot } = await make(3, [0n, 1n, 0n]);
  const code = encodeBallotCode(CONTRACT, ballot);
  assert.match(code, /^gloki-ballot-2\.[A-Za-z0-9_-]+$/);
  assert.ok(code.length < 2500, `code is ${code.length} characters`);
  assert.deepEqual(decodeBallotCode(code), { contract: CONTRACT, ballot });
  assert.deepEqual(decodeBallotCode(`  ${code.replace(/(.{64})/g, '$1\r\n')}  `), { contract: CONTRACT, ballot });
  assert.equal(await check(decodeBallotCode(code).ballot), true);
});

test('a ballot code is read strictly', async () => {
  const { ballot } = await make(4, [0n, 1n, 0n]);
  const code = encodeBallotCode(CONTRACT, ballot);
  const body = JSON.parse(fromUtf8(Uint8Array.from(atob(code.slice(15).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))) as Record<string, unknown>;
  const withBody = (change: Record<string, unknown>) => 'gloki-ballot-2.' + toBase64Url(utf8(JSON.stringify({ ...body, ...change })));
  assert.deepEqual(decodeBallotCode(withBody({})).ballot, ballot);
  const bad = [
    '',
    'hello',
    code.slice(0, -7),
    code.replace('gloki-ballot-2.', 'gloki-ballot-1.'),
    'gloki-ballot-2.' + 'A'.repeat(9000),
    withBody({ contract: '0x12' }),
    withBody({ poll: 0 }),
    withBody({ poll: '1' }),
    withBody({ root: '-1' }),
    withBody({ root: undefined }),
    withBody({ root: '21888242871839275222246405745257275088548364400416034343698204186575808495617' }),
    withBody({ nullifier: '-1' }),
    withBody({ nullifier: '0x10' }),
    withBody({ nullifier: '21888242871839275222246405745257275088548364400416034343698204186575808495617' }),
    withBody({ commitment: toHex(ballot.commitment).slice(0, -2) }),
    withBody({ sealed: '' }),
    withBody({ sealed: 'x'.repeat(2049) }),
    withBody({ sealed: 'é'.repeat(1025) }),
    'gloki-ballot-2.' + toBase64Url(utf8('null')),
    'gloki-ballot-2.' + toBase64Url(utf8('[]')),
    withBody({ points: (body.points as string[]).slice(0, 7) }),
    withBody({ points: [...(body.points as string[]).slice(0, 7), 'abc'] }),
  ];
  for (const text of bad) await failsWith('malformed', () => decodeBallotCode(text));
});

test('after the close anyone with the round\'s signature opens and counts; a ballot that breaks the rules is spoiled', async () => {
  const quadratic = pollWith(boxes.timelock, { id: 3, kind: 'quadratic', credits: 100, scope: 555n });
  const good = [await make(0, [6n, 8n, 0n], quadratic), await make(1, [0n, 0n, 10n], quadratic)];
  // A voter who patches their device to overspend: the ballot is valid as a ballot, and only the opening shows it.
  const overspent = await make(2, [9n, 9n, 0n], { ...quadratic, credits: 1000 });
  // A voter who seals one thing and commits to another: nobody else can open it.
  const mismatched = await make(3, [1n, 1n, 1n], quadratic);
  const other = await make(3, [2n, 2n, 2n], quadratic);
  const records = [good[0].ballot, good[1].ballot, overspent.ballot, { ...mismatched.ballot, sealed_choices: other.ballot.sealed_choices }].map((b) => ({
    nullifier: b.nullifier.toString(),
    commitment: toHex(b.commitment),
    sealed_choices: toHex(b.sealed_choices),
    state: '0',
  }));
  const { openings, unreadable } = await openBallots(quadratic, castBallotsOf(records), boxes.signature());
  assert.deepEqual(openings.map((o) => o.number), [1, 2, 3]);
  assert.deepEqual(unreadable, [4]);
  assert.deepEqual(openings[0].salt, good[0].receipt.salt);
  assert.deepEqual(countOpenings(quadratic, openings), { totals: [6n, 8n, 10n], counted: 2, spoiled: 1 });
  const values = openValues(quadratic.id, openings);
  assert.deepEqual(values.ballot_numbers, [1, 2, 3]);
  assert.deepEqual(values.choices, ['6', '8', '0', '0', '0', '10', '9', '9', '0']);
  assert.equal(values.salts.length, 3);
  // Ballots already opened are left alone.
  const again = await openBallots(quadratic, castBallotsOf(records.map((r, i) => ({ ...r, state: i < 3 ? '1' : '0' }))), boxes.signature());
  assert.deepEqual(again, { openings: [], unreadable: [4] });
  // A later page of the contract's list keeps the contract's numbers.
  assert.deepEqual(castBallotsOf(records.slice(2), 3).map((b) => b.number), [3, 4]);
});

test('a poll is read from the contract\'s reply', async () => {
  const record = {
    question: 'q', kind: 'quadratic', labels: ['4', '7', '9'], options: '3', credits: '100', min_roll: '5', closes_at: '1800000000', opening_ends_at: '1800003600',
    scope: '555', timelock: JSON.stringify(boxes.timelock), cast: '0', counted: '0', spoiled: '0', totals: ['0', '0', '0'],
  };
  assert.deepEqual(pollOf(7, record), { id: 7, kind: 'quadratic', labels: ['4', '7', '9'], options: 3, credits: 100, min_roll: 5, closes_at: 1800000000, opening_ends_at: 1800003600, scope: 555n, timelock: boxes.timelock });
  await failsWith('malformed', () => pollOf(7, { ...record, kind: 'ranked' }));
  await failsWith('malformed', () => pollOf(7, { ...record, timelock: '{}' }));
});
