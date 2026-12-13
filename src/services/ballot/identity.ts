// A voter's identity for secret ballots: a Semaphore v4 identity (an EdDSA key
// on Baby Jubjub). Its public key is the voter's ballot paper in their group
// (a community), and its commitment goes on the roll of each of the group's
// votes; the key itself never leaves the device.
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { Identity } from '@semaphore-protocol/identity';
import { poseidon2 } from 'poseidon-lite/poseidon2';
import { utf8 } from './encoding.ts';
import { BallotError } from './errors.ts';

export type VoterIdentity = Identity;

const SECRET_LENGTH = 32;

/** A new device secret, from which every group's identity is derived. Back this up, nothing else. */
export const newVoterSecret = (): Uint8Array => randomBytes(SECRET_LENGTH);

/**
 * The identity for one group of voters, derived from the device secret and
 * the group's id (a community's contract id). A different identity per group
 * means two groups' ballot papers can't be matched, and one secret restores
 * them all.
 */
export function voterIdentityFor(secret: Uint8Array, groupId: string): VoterIdentity {
  if (secret.length !== SECRET_LENGTH) throw new BallotError('invalid-argument', 'a voter secret is 32 bytes');
  if (!groupId) throw new BallotError('invalid-argument', 'an identity needs its group\'s id');
  const key = hkdf(sha256, secret, utf8('gloki-ballot/v1'), utf8(`identity|${groupId.toLowerCase()}`), 32);
  return new Identity(key);
}

/** What stands for the voter on a roll. */
export const commitmentOf = (identity: VoterIdentity): bigint => identity.commitment;

/** The commitment of the identity with this public key, as a roll works it out from a ballot paper. */
export const commitmentOfKey = (x: bigint, y: bigint): bigint => poseidon2([x, y]);
