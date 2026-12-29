// The roll: the frozen list of identity commitments a poll's voters prove
// membership in. Rebuilt on the device from the contract's list, as the same
// lean incremental Merkle tree (Poseidon) the contract keeps.
import { Group } from '@semaphore-protocol/group';
import { repeats } from './crowd.ts';
import { BallotError } from './errors.ts';

/** Depth of the circuit; the contract's TREE_DEPTH. */
export const TREE_DEPTH = 16;

export type Roll = Group;

/** The roll from the commitments in the order the contract lists them. */
export function rollOf(commitments: readonly bigint[]): Roll {
  if (commitments.length > 2 ** TREE_DEPTH) throw new BallotError('invalid-argument', 'the roll is larger than the circuit allows');
  // The contract refuses a key twice, so a list with one twice is not the contract's: it would make a voter look like several.
  if (repeats(commitments)) throw new BallotError('malformed', 'a voter is on the roll more than once');
  return new Group([...commitments]);
}

export interface MembershipPath {
  root: bigint;
  index: number;
  length: number;
  /** Padded with zeros to TREE_DEPTH; the circuit ignores levels past `length`. */
  siblings: bigint[];
}

export function membershipPath(roll: Roll, commitment: bigint): MembershipPath {
  const index = roll.indexOf(commitment);
  if (index < 0) throw new BallotError('not-on-roll', 'this identity is not on the roll');
  const proof = roll.generateMerkleProof(index);
  const siblings = Array.from({ length: TREE_DEPTH }, (_, i) => proof.siblings[i] ?? 0n);
  return { root: proof.root, index: proof.index, length: proof.siblings.length, siblings };
}
