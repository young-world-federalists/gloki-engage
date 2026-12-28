// The zero-knowledge proof on a ballot: "I am on this roll, this is my one
// nullifier for this scope, and I stand behind this message", without saying
// which member. Semaphore v4's circuit and trusted-setup keys, unchanged, run
// with snarkjs. Only the glue is here.
import { groth16, type Groth16Proof } from 'snarkjs';
import { signal, SNARK_FIELD } from './encoding.ts';
import { BallotError } from './errors.ts';
import type { VoterIdentity } from './identity.ts';
import { membershipPath, type Roll } from './roll.ts';

/** The circuit and proving key for TREE_DEPTH: file paths in Node, URLs or bytes in a browser. */
export interface ProofArtifacts {
  wasm: string | Uint8Array;
  zkey: string | Uint8Array;
}

export interface MembershipProof {
  root: bigint;
  nullifier: bigint;
  /** The Groth16 proof as Semaphore packs it for a contract. */
  points: bigint[];
}

export interface ProveInput {
  identity: VoterIdentity;
  roll: Roll;
  /** Any 256-bit value; the proof is bound to it. */
  message: bigint;
  /** Any 256-bit value; one nullifier per identity and scope. */
  scope: bigint;
  artifacts: ProofArtifacts;
  /** No worker threads: slower, but nothing is left running (tests, Node scripts). */
  singleThread?: boolean;
}

// snarkjs makes a WebAssembly memory of 2 GB for every proof unless told a size, for circuits built
// with circom 1. Semaphore's circuit brings its own memory and never touches that one. Chrome on
// Linux lets a tab hold 8 GB on a computer with 16 GB or less, and a vote makes three proofs, so
// the tab died with "Aw, Snap! SIGILL" (28 Dec 2026). One page (64 KB) is the least snarkjs takes.
const WITNESS_OPTIONS = { memorySize: 1 };

export async function proveMembership(input: ProveInput): Promise<MembershipProof> {
  const path = membershipPath(input.roll, input.identity.commitment);
  const { proof, publicSignals } = await groth16.fullProve(
    {
      secret: input.identity.secretScalar,
      merkleProofLength: path.length,
      merkleProofIndex: path.index,
      merkleProofSiblings: path.siblings,
      scope: signal(input.scope),
      message: signal(input.message),
    },
    input.artifacts.wasm,
    input.artifacts.zkey,
    undefined,
    WITNESS_OPTIONS,
    { singleThread: input.singleThread ?? false },
  );
  if (BigInt(publicSignals[0]) !== path.root) throw new BallotError('not-on-roll', 'the proof was made for another roll');
  return { root: path.root, nullifier: BigInt(publicSignals[1]), points: pack(proof) };
}

export interface VerifyInput extends MembershipProof {
  message: bigint;
  scope: bigint;
}

/** Checks a proof off the chain, against the circuit's published verification key (JSON). */
export async function verifyMembership(verificationKey: unknown, input: VerifyInput): Promise<boolean> {
  if (input.points.length !== 8 || input.nullifier >= SNARK_FIELD || input.root >= SNARK_FIELD) return false;
  const signals = [input.root, input.nullifier, signal(input.message), signal(input.scope)].map(String);
  try {
    return await groth16.verify(verificationKey, signals, unpack(input.points));
  } catch {
    return false; // points that are not on the curve are no proof
  }
}

// Semaphore's order (zk-kit packGroth16Proof): the two coordinates of each G2 limb are swapped.
const pack = (p: Groth16Proof): bigint[] =>
  [p.pi_a[0], p.pi_a[1], p.pi_b[0][1], p.pi_b[0][0], p.pi_b[1][1], p.pi_b[1][0], p.pi_c[0], p.pi_c[1]].map(BigInt);

function unpack(points: readonly bigint[]): Groth16Proof {
  const s = points.map(String);
  return {
    pi_a: [s[0], s[1], '1'],
    pi_b: [[s[3], s[2]], [s[5], s[4]], ['1', '0']],
    pi_c: [s[6], s[7], '1'],
    protocol: 'groth16',
    curve: 'bn128',
  };
}

/**
 * Stops the worker threads snarkjs starts (it keeps them for the next proof).
 * A browser tab never needs this; a Node script or test does, or it won't exit.
 */
export async function shutdownProver(): Promise<void> {
  const held = globalThis as { curve_bn128?: { terminate(): Promise<void> } | null };
  await held.curve_bn128?.terminate();
  held.curve_bn128 = null;
}
