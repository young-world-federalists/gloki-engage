// A device's count, the contract's and a box's on the same ledger, also when a
// voter with a changed app sealed something else than they committed to.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { ballotMessage, openingCommitment, type Poll } from './ballot.ts';
import { encodeSealedChoices } from './encoding.ts';
import { commitmentOf, newVoterSecret, voterIdentityFor } from './identity.ts';
import { proveMembership, shutdownProver } from './proof.ts';
import { rollOf } from './roll.ts';
import { countAll, countOpenings, openBallots, recount, type CastBallot, type Opening } from './tally.ts';
import { artifacts, pollWith, testNetwork, verificationKey } from './testSupport.ts';
import { seal, unseal } from './timelock.ts';

after(shutdownProver);

const net = testNetwork();
const poll = pollWith(net.timelock, { kind: 'quadratic', credits: 25 });
const voters = [0, 1, 2].map(() => voterIdentityFor(newVoterSecret(), '0xc0'));
const roll = rollOf(voters.map(commitmentOf));
const check = { root: roll.root, verificationKey };

/** A ballot that commits to `choices` and seals `sealed`. */
async function cast(voter: number, choices: bigint[], sealed = choices): Promise<{ ballot: CastBallot; opening: Opening }> {
  const salt = new Uint8Array(32).fill(voter + 1);
  const commitment = openingCommitment(poll.scope, choices, salt);
  const sealed_choices = await seal(encodeSealedChoices(sealed, salt), poll.timelock);
  const proof = await proveMembership({ identity: voters[voter], roll, message: ballotMessage(commitment, sealed_choices), scope: poll.scope, artifacts, singleThread: true });
  return { ballot: { number: voter + 1, commitment, sealed_choices, state: 0, nullifier: proof.nullifier, points: proof.points }, opening: { number: voter + 1, choices, salt } };
}
const plain = await cast(0, [3n, 4n, 0n]);
const second = await cast(1, [0n, 5n, 0n]);
const odd = await cast(2, [1n, 0n, 2n], [5n, 0n, 0n]); // commits to one thing, seals another
const all = [plain, second, odd];
const ledger = (...states: number[]): CastBallot[] => all.map((c, i) => ({ ...c.ballot, state: states[i] }));
/** What the contract reports once these ballots were opened: it checks an opening against the commitment, not the sealed text. */
const contract = (...which: number[]) => countOpenings(poll, which.map((i) => all[i].opening));
const plus = (r: ReturnType<typeof contract>, i: number, by: bigint) => ({ ...r, totals: r.totals.map((v, j) => (i === j ? v + by : v)) });
const again = (states: number[], reported: ReturnType<typeof contract>) => recount(poll, ledger(...states), net.signature(), reported, check);

test('what the boxes opened is what every device counts', async () => {
  const { openings, unreadable } = await openBallots(poll, ledger(0, 0, 0), net.signature());
  assert.deepEqual([openings.map((o) => o.number), unreadable], [[1, 2], [3]]);
  assert.deepEqual(await again([1, 1, 0], contract(0, 1)), { agrees: true, ballots: 3 });
  assert.equal((await again([1, 1, 0], plus(contract(0, 1), 0, 1n))).agrees, false);
});

test('a ballot its voter opened by hand is counted by the contract, and does not make the recount call the result wrong (H1-1)', async () => {
  const reported = contract(0, 1, 2);
  assert.deepEqual(await again([1, 1, 1], reported), { agrees: true, ballots: 3, byHand: 1 });
  assert.deepEqual(await countAll(poll, ledger(1, 1, 1), net.signature(), reported), reported);
  // Before the voter opens it, it is in no count.
  assert.deepEqual(await countAll(poll, ledger(1, 1, 0), net.signature(), contract(0, 1)), contract(0, 1));
});

test('a false total does not hide behind such a ballot', async () => {
  const reported = contract(0, 1, 2);
  // One ballot of 25 credits cannot hold 5 and 2 votes, nor take votes away.
  for (const false_ of [plus(reported, 0, 4n), plus(reported, 1, -1n), { ...reported, counted: 4 }, { ...reported, spoiled: 1 }]) {
    assert.equal((await again([1, 1, 1], false_)).agrees, false);
    assert.deepEqual(await countAll(poll, ledger(1, 1, 1), net.signature(), false_), contract(0, 1));
  }
  // The ledger may not call a ballot that opens here, and is valid, spoiled.
  assert.equal((await again([2, 1, 0], { ...contract(1), spoiled: 1 })).agrees, false);
});

test('a ballot spoiled by hand adds no votes', async () => {
  const spoiled = { ...contract(0, 1), spoiled: 1 };
  assert.deepEqual(await again([1, 1, 2], spoiled), { agrees: true, ballots: 3, byHand: 1 });
  assert.equal((await again([1, 1, 2], plus(spoiled, 2, 1n))).agrees, false);
});

test('ballots nobody opened in time are told apart from a false total', async () => {
  assert.deepEqual(await again([1, 0, 0], contract(0)), { agrees: false, ballots: 3, left: 1 });
  assert.deepEqual(await again([1, 0, 0], plus(contract(0), 1, 1n)), { agrees: false, ballots: 3 });
});

test('approval: ballots opened by hand can give an option one vote each', async () => {
  const approval: Poll = { ...poll, kind: 'approval', credits: 0 };
  const odds = [0, 1].map((i): CastBallot => ({ ...plain.ballot, number: i + 1, commitment: new Uint8Array(32), state: 1 }));
  const reported = { totals: [2n, 1n, 0n], counted: 2, spoiled: 0 };
  assert.deepEqual(await countAll(approval, odds, net.signature(), reported), reported);
  assert.deepEqual((await countAll(approval, odds, net.signature(), { ...reported, totals: [3n, 1n, 0n] })).totals, [0n, 0n, 0n]);
});

test('the page gets a turn between ballots (H1-5)', async () => {
  let turns = 0;
  const timer = setInterval(() => turns++, 0);
  await openBallots(poll, [...ledger(0, 0, 0), ...ledger(0, 0, 0)], net.signature());
  clearInterval(timer);
  assert.ok(turns >= 5, `${turns} turns`);
});

test('two polls opened at once leave console.log as it was (H1-3)', async () => {
  const log = console.log;
  const { sealed_choices } = plain.ballot;
  await Promise.all([unseal(sealed_choices, poll.timelock, net.signature()), unseal(sealed_choices, poll.timelock, net.signature())]);
  assert.equal(console.log, log);
});

test('a device that cannot check a proof gives no verdict, and a proof that is none is called out', async () => {
  // Checks started together share one curve, and with it one set of worker threads.
  await shutdownProver();
  const fine = () => again([1, 1, 0], contract(0, 1));
  assert.deepEqual((await Promise.all([fine(), fine()])).map((r) => r.agrees), [true, true]);

  const bent = ledger(1, 1, 0).map((b, i) => (i === 0 ? { ...b, points: [1n, 1n, ...b.points!.slice(2)] } : b));
  assert.equal((await recount(poll, bent, net.signature(), contract(0, 1), check)).agrees, false);
  await assert.rejects(recount(poll, ledger(1, 1, 0), net.signature(), contract(0, 1), { ...check, verificationKey: null }));
});
