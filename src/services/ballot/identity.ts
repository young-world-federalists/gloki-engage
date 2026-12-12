// A voter's identity for secret ballots: a Semaphore v4 identity (an EdDSA key
// on Baby Jubjub). Its commitment goes on a contract's roll in the voter's own
// name; the key itself never leaves the device.
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { Identity } from '@semaphore-protocol/identity';
import { utf8 } from './encoding.ts';
import { BallotError } from './errors.ts';

export type VoterIdentity = Identity;

const SECRET_LENGTH = 32;

/** A new device secret, from which every roll's identity is derived. Back this up, nothing else. */
export const newVoterSecret = (): Uint8Array => randomBytes(SECRET_LENGTH);

/**
 * The identity for one roll, derived from the device secret and the roll's
 * contract id. A different identity per contract means two rolls can't be
 * matched by their commitments, and one secret restores them all.
 */
export function voterIdentityFor(secret: Uint8Array, contractId: string): VoterIdentity {
  if (secret.length !== SECRET_LENGTH) throw new BallotError('invalid-argument', 'a voter secret is 32 bytes');
  if (!contractId) throw new BallotError('invalid-argument', 'a roll needs its contract id');
  const key = hkdf(sha256, secret, utf8('gloki-ballot/v1'), utf8(`identity|${contractId.toLowerCase()}`), 32);
  return new Identity(key);
}

/** What the voter enrols on the roll. */
export const commitmentOf = (identity: VoterIdentity): bigint => identity.commitment;
