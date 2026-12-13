// Why the contract takes an identity's key and hashes it itself, instead of
// taking a commitment as given.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groth16 } from 'snarkjs';
import { commitmentOf, commitmentOfKey, keyValues, newVoterSecret, rollOf, voterIdentityFor } from './index.ts';
import { artifacts } from './testSupport.ts';

const identity = () => voterIdentityFor(newVoterSecret(), '0x' + '11'.repeat(32));

test('the key on a ballot paper hashes to its identity\'s commitment (a two-leaf tree hashes the same way)', () => {
  const id = identity();
  const { key_x, key_y } = keyValues(id);
  assert.equal(commitmentOfKey(BigInt(key_x), BigInt(key_y)), commitmentOf(id));
  assert.equal(rollOf([BigInt(key_x), BigInt(key_y)]).root, commitmentOf(id));
});

test('a leaf that is the hash of two commitments would let both identities vote', async () => {
  // The circuit hashes a leaf's key and a tree's inner nodes with the same
  // function and takes the path's length from the prover. So if a roll took
  // any number as a leaf, someone could put in the root of a tree of their
  // own identities and cast one ballot for each. This shows the circuit
  // accepts it; the contract's check (tools/ibc-check/ballot.mjs) refuses it.
  const [a, b] = [identity(), identity()];
  const leaf = rollOf([commitmentOf(a), commitmentOf(b)]).root;
  const roll = rollOf([111n, leaf, 333n]);
  const path = roll.generateMerkleProof(1);
  const nullifiers = [];
  for (const [who, sibling, bit] of [[a, commitmentOf(b), 0], [b, commitmentOf(a), 1]] as const) {
    const siblings = [sibling, ...path.siblings];
    while (siblings.length < 16) siblings.push(0n);
    const { publicSignals } = await groth16.fullProve(
      { secret: who.secretScalar, merkleProofLength: path.siblings.length + 1, merkleProofIndex: (path.index << 1) | bit, merkleProofSiblings: siblings, scope: 1n, message: 2n },
      artifacts.wasm, artifacts.zkey, undefined, undefined, { singleThread: true },
    );
    assert.equal(BigInt(publicSignals[0]), roll.root);
    nullifiers.push(publicSignals[1]);
  }
  assert.notEqual(nullifiers[0], nullifiers[1]);
});
