// Device keys: the key pair a member's device holds so that others can hand
// it epoch secrets.
//
//   public key record  = header(6) | X-Wing public key (1216)   1222 bytes, goes into the key ring contract
//   secret key record  = header(6) | X-Wing seed (32)             38 bytes, never leaves the device
//
// Both carry the suite id, so a device that later holds keys of two suites
// can tell them apart.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { concat, systemRng, toBytes, type Rng } from './bytes.ts';
import { DEFAULT_SUITE, HEADER_LENGTH, Kind, encodeHeader, parseHeader, suiteInfo } from './envelope.ts';
import { CryptoError } from './errors.ts';
import { generateKeyPair, publicKeyOf } from './hpke.ts';

export interface DeviceKeyPair {
  /** Secret key record. Keep it on the device. */
  secretKey: Uint8Array;
  /** Public key record, to register in the key ring. */
  publicKey: Uint8Array;
}

/** Makes a new device key pair. */
export async function generateDeviceKey(rng: Rng = systemRng): Promise<DeviceKeyPair> {
  const suite = DEFAULT_SUITE;
  const { secretKey, publicKey } = generateKeyPair(rng);
  return {
    secretKey: concat(encodeHeader(Kind.DeviceSecretKey, suite), secretKey),
    publicKey: concat(encodeHeader(Kind.DevicePublicKey, suite), publicKey),
  };
}

function parseKey(record: Uint8Array | string, kind: Kind, length: (suite: number) => number): { suite: number; key: Uint8Array } {
  const { suite, bytes } = parseHeader(record, kind);
  const expected = length(suite);
  if (bytes.length !== HEADER_LENGTH + expected) {
    throw new CryptoError('malformed', `a device key of this suite must be ${HEADER_LENGTH + expected} bytes, got ${bytes.length}`);
  }
  return { suite, key: bytes.subarray(HEADER_LENGTH) };
}

/** Checks a public key record's header and length and returns the raw key. */
export const parseDevicePublicKey = (record: Uint8Array | string): { suite: number; key: Uint8Array } =>
  parseKey(record, Kind.DevicePublicKey, (suite) => suiteInfo(suite).publicKey);

/** Checks a secret key record's header and length and returns the raw seed. */
export const parseDeviceSecretKey = (record: Uint8Array | string): { suite: number; key: Uint8Array } =>
  parseKey(record, Kind.DeviceSecretKey, (suite) => suiteInfo(suite).secretKey);

/** The public key record that belongs to a secret key record. */
export async function devicePublicKeyOf(secretKey: Uint8Array | string): Promise<Uint8Array> {
  const { suite, key } = parseDeviceSecretKey(secretKey);
  return concat(encodeHeader(Kind.DevicePublicKey, suite), publicKeyOf(key));
}

/**
 * A 32-byte id for a public key record: its keccak256, which is what
 * Solidity's `keccak256(record)` gives. Use it as the mapping key for wraps.
 */
export function deviceKeyId(publicKey: Uint8Array | string): Uint8Array {
  const bytes = toBytes(publicKey, 'the device public key');
  parseDevicePublicKey(bytes);
  return keccak_256(bytes);
}
