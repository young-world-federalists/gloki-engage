// HPKE (RFC 9180), base mode, one message per encapsulation, for one suite:
//
//   KEM  0x647a  X-Wing (ML-KEM-768 with X25519), draft-connolly-cfrg-xwing-kem
//   KDF  0x0001  HKDF-SHA256
//   AEAD 0x0003  ChaCha20-Poly1305
//
// This exact triple has published test vectors in draft-ietf-hpke-pq, and
// Go's standard library implements it (crypto/hpke, Go 1.26 and later), so
// what this file seals can be opened without any third-party code.
//
// Only what the key wrap needs is here: no PSK or auth modes, no exporter, no
// multi-message contexts. The primitives come from the noble libraries; this
// file is the RFC's key schedule and nothing else.
import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { expand, extract } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { ml_kem768_x25519 as xwing } from '@noble/post-quantum/hybrid.js';
import { concat, systemRng, u16, utf8, wipe, type Rng } from './bytes.ts';
import { CryptoError } from './errors.ts';

const KEM_ID = 0x647a;
const KDF_ID = 0x0001;
const AEAD_ID = 0x0003;

export const PUBLIC_KEY_LENGTH = 1216;
const SECRET_KEY_LENGTH = 32;
export const ENCAPSULATION_LENGTH = 1120;
/** Randomness one encapsulation consumes: 32 bytes for ML-KEM, 32 for the X25519 ephemeral key. */
const ENCAPSULATION_RANDOMNESS = 64;
const KEY_LENGTH = 32;
const NONCE_LENGTH = 12;
const TAG_LENGTH = 16;

const EMPTY = new Uint8Array(0);
const HPKE_V1 = utf8('HPKE-v1');
const SUITE_ID = concat(utf8('HPKE'), u16(KEM_ID), u16(KDF_ID), u16(AEAD_ID));
const MODE_BASE = Uint8Array.of(0x00);

const labeledExtract = (salt: Uint8Array, label: string, ikm: Uint8Array): Uint8Array =>
  extract(sha256, concat(HPKE_V1, SUITE_ID, utf8(label), ikm), salt);

const labeledExpand = (prk: Uint8Array, label: string, info: Uint8Array, length: number): Uint8Array =>
  expand(sha256, prk, concat(u16(length), HPKE_V1, SUITE_ID, utf8(label), info), length);

/** RFC 9180 section 5.1, KeySchedule, for mode_base (no PSK). */
export function keySchedule(sharedSecret: Uint8Array, info: Uint8Array): { key: Uint8Array; baseNonce: Uint8Array } {
  const pskIdHash = labeledExtract(EMPTY, 'psk_id_hash', EMPTY);
  const infoHash = labeledExtract(EMPTY, 'info_hash', info);
  const context = concat(MODE_BASE, pskIdHash, infoHash);
  const secret = labeledExtract(sharedSecret, 'secret', EMPTY);
  const key = labeledExpand(secret, 'key', context, KEY_LENGTH);
  const baseNonce = labeledExpand(secret, 'base_nonce', context, NONCE_LENGTH);
  wipe(secret);
  return { key, baseNonce };
}

/** A new X-Wing key pair. The secret key is the 32-byte seed. */
export function generateKeyPair(rng: Rng = systemRng): { secretKey: Uint8Array; publicKey: Uint8Array } {
  const seed = rng(SECRET_KEY_LENGTH);
  if (seed.length !== SECRET_KEY_LENGTH) throw new CryptoError('invalid-argument', 'the random source returned the wrong length');
  const { secretKey, publicKey } = xwing.keygen(seed);
  return { secretKey, publicKey };
}

export const publicKeyOf = (secretKey: Uint8Array): Uint8Array => xwing.getPublicKey(secretKey);

/**
 * Single-shot seal (RFC 9180 section 6.1): encapsulate to the recipient,
 * run the key schedule, encrypt one message with sequence number 0.
 */
export function sealBase(
  recipientPublicKey: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array,
  plaintext: Uint8Array,
  rng: Rng = systemRng,
): { enc: Uint8Array; ciphertext: Uint8Array } {
  if (recipientPublicKey.length !== PUBLIC_KEY_LENGTH) {
    throw new CryptoError('invalid-argument', `a public key must be ${PUBLIC_KEY_LENGTH} bytes`);
  }
  const randomness = rng(ENCAPSULATION_RANDOMNESS);
  if (randomness.length !== ENCAPSULATION_RANDOMNESS) {
    throw new CryptoError('invalid-argument', 'the random source returned the wrong length');
  }
  let encapsulated: { cipherText: Uint8Array; sharedSecret: Uint8Array };
  try {
    encapsulated = xwing.encapsulate(recipientPublicKey, randomness);
  } catch (err) {
    throw new CryptoError('invalid-argument', 'the recipient public key is not valid', { cause: err });
  } finally {
    wipe(randomness);
  }
  const { key, baseNonce } = keySchedule(encapsulated.sharedSecret, info);
  const ciphertext = chacha20poly1305(key, baseNonce, aad).encrypt(plaintext);
  wipe(encapsulated.sharedSecret, key, baseNonce);
  return { enc: encapsulated.cipherText, ciphertext };
}

/** Single-shot open. Every failure is reported the same way. */
export function openBase(
  enc: Uint8Array,
  recipientSecretKey: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array,
  ciphertext: Uint8Array,
): Uint8Array {
  if (recipientSecretKey.length !== SECRET_KEY_LENGTH) {
    throw new CryptoError('invalid-argument', `a secret key must be ${SECRET_KEY_LENGTH} bytes`);
  }
  if (enc.length !== ENCAPSULATION_LENGTH || ciphertext.length < TAG_LENGTH) {
    throw new CryptoError('malformed', 'the encapsulated key or the ciphertext has the wrong length');
  }
  let sharedSecret: Uint8Array | undefined;
  let schedule: { key: Uint8Array; baseNonce: Uint8Array } | undefined;
  try {
    sharedSecret = xwing.decapsulate(enc, recipientSecretKey);
    schedule = keySchedule(sharedSecret, info);
    return chacha20poly1305(schedule.key, schedule.baseNonce, aad).decrypt(ciphertext);
  } catch (err) {
    throw new CryptoError('decrypt-failed', 'this key cannot open the wrapped secret', { cause: err });
  } finally {
    if (sharedSecret) wipe(sharedSecret);
    if (schedule) wipe(schedule.key, schedule.baseNonce);
  }
}
