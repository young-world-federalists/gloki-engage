// The one symmetric construction, used for content and for epoch links.
//
//   envelope = header(6) | epoch(4) | salt(32) | commitment(32) | ciphertext
//
//   prk        = HKDF-Extract(salt = salt, ikm = epoch secret)
//   key, nonce = HKDF-Expand(prk, 0x01 | info, 44)      split 32 | 12
//   commitment = HKDF-Expand(prk, 0x02 | info, 32)
//   ciphertext = ChaCha20-Poly1305(key, nonce, aad = header | epoch | salt | commitment, plaintext)
//
// `info` names the purpose, the header, the epoch, the key ring and the
// caller's context, each length-prefixed.
//
// Why it is built this way:
// - Every message has its own key, from a fresh 32-byte salt, so there is no
//   nonce to reuse and no limit on messages per epoch secret.
// - ChaCha20-Poly1305 alone does not commit to its key: a ciphertext can be
//   made that opens under two keys to two different texts. The commitment is
//   one HMAC-SHA256 output over the key and the whole context, so each
//   envelope opens one way only. It is checked before anything is decrypted.
// - The context goes into the key derivation, so a ciphertext moved to
//   another author, contract, scope or key ring derives a different key and
//   fails.
import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { expand, extract } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { concat, lengthPrefixed, readU32, sameBytes, systemRng, u32, utf8, wipe, type Rng } from './bytes.ts';
import { HEADER_LENGTH, encodeHeader, parseHeader, suiteInfo, type Kind } from './envelope.ts';
import { CryptoError } from './errors.ts';

const EPOCH_LENGTH = 4;
const SALT_LENGTH = 32;
const COMMITMENT_LENGTH = 32;
const KEY_LENGTH = 32;
const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;
const PREFIX_LENGTH = HEADER_LENGTH + EPOCH_LENGTH + SALT_LENGTH + COMMITMENT_LENGTH;

/** Bytes an envelope adds to its (padded) plaintext: 90. */
export const SEALED_OVERHEAD = PREFIX_LENGTH + TAG_LENGTH;

const PURPOSE_KEY = Uint8Array.of(0x01);
const PURPOSE_COMMITMENT = Uint8Array.of(0x02);

export function assertEpoch(epoch: number): void {
  if (!Number.isInteger(epoch) || epoch < 1 || epoch > 0xffffffff) {
    throw new CryptoError('invalid-argument', 'an epoch is a whole number from 1 to 4,294,967,295');
  }
}

export function assertSecret(secret: Uint8Array, suite: number): void {
  const { epochSecret } = suiteInfo(suite);
  if (!(secret instanceof Uint8Array) || secret.length !== epochSecret) {
    throw new CryptoError('invalid-argument', `an epoch secret must be ${epochSecret} bytes`);
  }
}

export function assertRing(ring: Uint8Array): void {
  if (ring.length === 0 || ring.length > 64) {
    throw new CryptoError('invalid-argument', 'a key ring id must be 1 to 64 bytes');
  }
}

interface Derived {
  key: Uint8Array;
  nonce: Uint8Array;
  commitment: Uint8Array;
}

/** Internal: exported for the test vectors only. */
export function derive(secret: Uint8Array, salt: Uint8Array, info: Uint8Array): Derived {
  const prk = extract(sha256, secret, salt);
  const keyAndNonce = expand(sha256, prk, concat(PURPOSE_KEY, info), KEY_LENGTH + NONCE_LENGTH);
  const commitment = expand(sha256, prk, concat(PURPOSE_COMMITMENT, info), COMMITMENT_LENGTH);
  const derived = {
    key: keyAndNonce.slice(0, KEY_LENGTH),
    nonce: keyAndNonce.slice(KEY_LENGTH),
    commitment,
  };
  wipe(prk, keyAndNonce);
  return derived;
}

/** Internal: exported for the test vectors only. */
export const infoFor = (label: string, header: Uint8Array, epoch: number, ring: Uint8Array, context: Uint8Array): Uint8Array =>
  concat(lengthPrefixed(utf8(label)), header, u32(epoch), lengthPrefixed(ring), context);

export interface SealInput {
  kind: Kind;
  /** Domain-separation label, one per kind. */
  label: string;
  suite: number;
  ring: Uint8Array;
  epoch: number;
  secret: Uint8Array;
  /** The caller's context, already encoded with length prefixes. */
  context: Uint8Array;
  plaintext: Uint8Array;
}

export function seal(input: SealInput, rng: Rng = systemRng): Uint8Array {
  const { kind, label, suite, ring, epoch, secret, context, plaintext } = input;
  assertRing(ring);
  assertEpoch(epoch);
  assertSecret(secret, suite);
  const salt = rng(SALT_LENGTH);
  if (salt.length !== SALT_LENGTH) throw new CryptoError('invalid-argument', 'the random source returned the wrong length');
  const header = encodeHeader(kind, suite);
  const { key, nonce, commitment } = derive(secret, salt, infoFor(label, header, epoch, ring, context));
  const prefix = concat(header, u32(epoch), salt, commitment);
  const ciphertext = chacha20poly1305(key, nonce, prefix).encrypt(plaintext);
  wipe(key, nonce);
  return concat(prefix, ciphertext);
}

/** The epoch an envelope of this construction names, after checking its header and length. */
export function sealedEpoch(envelope: Uint8Array | string, kind: Kind): { epoch: number; suite: number; bytes: Uint8Array } {
  const { suite, bytes } = parseHeader(envelope, kind);
  if (bytes.length < PREFIX_LENGTH + TAG_LENGTH) throw new CryptoError('malformed', 'the envelope is too short');
  const epoch = readU32(bytes, HEADER_LENGTH);
  if (epoch < 1) throw new CryptoError('malformed', 'the envelope names epoch 0');
  return { epoch, suite, bytes };
}

export interface OpenInput {
  kind: Kind;
  label: string;
  ring: Uint8Array;
  secret: Uint8Array;
  context: Uint8Array;
  envelope: Uint8Array;
}

export function open(input: OpenInput): Uint8Array {
  const { kind, label, ring, secret, context, envelope } = input;
  assertRing(ring);
  const { epoch, suite, bytes } = sealedEpoch(envelope, kind);
  assertSecret(secret, suite);
  const header = bytes.subarray(0, HEADER_LENGTH);
  const salt = bytes.subarray(HEADER_LENGTH + EPOCH_LENGTH, HEADER_LENGTH + EPOCH_LENGTH + SALT_LENGTH);
  const prefix = bytes.subarray(0, PREFIX_LENGTH);
  const commitment = bytes.subarray(PREFIX_LENGTH - COMMITMENT_LENGTH, PREFIX_LENGTH);
  const derived = derive(secret, salt, infoFor(label, header, epoch, ring, context));
  try {
    if (!sameBytes(derived.commitment, commitment)) {
      throw new CryptoError('decrypt-failed', 'the content could not be decrypted');
    }
    return chacha20poly1305(derived.key, derived.nonce, prefix).decrypt(bytes.subarray(PREFIX_LENGTH));
  } catch (err) {
    if (err instanceof CryptoError) throw err;
    throw new CryptoError('decrypt-failed', 'the content could not be decrypted', { cause: err });
  } finally {
    wipe(derived.key, derived.nonce);
  }
}
