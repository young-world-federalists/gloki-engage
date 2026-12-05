// The self-describing header at the front of everything this module writes.
//
//   offset 0  2 bytes  magic "GK" (0x47 0x4B)
//   offset 2  1 byte   format version (the byte layout)
//   offset 3  1 byte   kind (what the bytes are)
//   offset 4  2 bytes  suite id, big-endian (which algorithms)
//
// Version and suite are separate on purpose. A new suite swaps algorithms and
// keeps the layout; a new version changes the layout. A reader refuses any
// value it doesn't know, and the header is authenticated in every envelope,
// so nobody can relabel old bytes as a different suite.
import { concat, readU16, toBytes, u16 } from './bytes.ts';
import { CryptoError } from './errors.ts';

const MAGIC = Uint8Array.of(0x47, 0x4b);
export const FORMAT_VERSION = 1;
export const HEADER_LENGTH = 6;

/** What an envelope holds. */
export const Kind = {
  /** A device's public key, as registered in the key ring. */
  DevicePublicKey: 0x01,
  /** A device's secret key. Stays on the device: never write it to a contract or a server. */
  DeviceSecretKey: 0x02,
  /** One epoch secret, encrypted to one device key. */
  KeyWrap: 0x03,
  /** The previous epoch's secret, encrypted under the next one. */
  EpochLink: 0x04,
  /** Member content, encrypted under an epoch secret. */
  Content: 0x05,
} as const;
export type Kind = (typeof Kind)[keyof typeof Kind];

/**
 * Suite 0x0001, "GK1".
 *
 * - Key wrap: HPKE base mode (RFC 9180) with KEM 0x647a (X-Wing: ML-KEM-768
 *   with X25519), KDF 0x0001 (HKDF-SHA256) and AEAD 0x0003 (ChaCha20-Poly1305).
 *   The identifiers are the registered HPKE ones.
 * - Content and epoch links: a key, nonce and commitment derived with
 *   HKDF-SHA256 from the epoch secret and a fresh salt, then ChaCha20-Poly1305.
 */
export const SUITE_GK1 = 0x0001;

export interface SuiteInfo {
  id: number;
  name: string;
  /** HPKE identifiers of the key wrap. */
  hpke: { kem: number; kdf: number; aead: number };
  /** Byte lengths. */
  publicKey: number;
  secretKey: number;
  encapsulation: number;
  epochSecret: number;
  salt: number;
  commitment: number;
  tag: number;
}

const GK1: SuiteInfo = {
  id: SUITE_GK1,
  name: 'GK1: X-Wing, HKDF-SHA256, ChaCha20-Poly1305',
  hpke: { kem: 0x647a, kdf: 0x0001, aead: 0x0003 },
  publicKey: 1216,
  secretKey: 32,
  encapsulation: 1120,
  epochSecret: 32,
  salt: 32,
  commitment: 32,
  tag: 16,
};

const SUITES = new Map<number, SuiteInfo>([[SUITE_GK1, GK1]]);

/** The suite new envelopes are written with. */
export const DEFAULT_SUITE: number = GK1.id;

export function suiteInfo(id: number): SuiteInfo {
  const suite = SUITES.get(id);
  if (!suite) {
    throw new CryptoError('unsupported-suite', `algorithm suite 0x${id.toString(16).padStart(4, '0')} is not supported`);
  }
  return suite;
}

/** The suite ids this build can read. */
export const supportedSuites = (): number[] => [...SUITES.keys()];

export interface EnvelopeHeader {
  version: number;
  kind: Kind;
  suite: number;
}

export const encodeHeader = (kind: Kind, suite: number): Uint8Array =>
  concat(MAGIC, Uint8Array.of(FORMAT_VERSION, kind), u16(suite));

/**
 * Reads and checks the header. With `expected`, the envelope must be of that
 * kind: a key wrap handed to the content decryptor is refused here, before
 * any key is touched.
 */
export function parseHeader(envelope: Uint8Array | string, expected?: Kind): EnvelopeHeader & { bytes: Uint8Array } {
  const bytes = toBytes(envelope, 'the envelope');
  if (bytes.length < HEADER_LENGTH || bytes[0] !== MAGIC[0] || bytes[1] !== MAGIC[1]) {
    throw new CryptoError('malformed', 'these bytes are not a Gloki encryption envelope');
  }
  const version = bytes[2];
  if (version !== FORMAT_VERSION) {
    throw new CryptoError('unsupported-version', `envelope format version ${version} is not supported`);
  }
  const kind = bytes[3];
  if (!Object.values(Kind).includes(kind as Kind)) {
    throw new CryptoError('malformed', `unknown envelope kind ${kind}`);
  }
  if (expected !== undefined && kind !== expected) {
    throw new CryptoError('wrong-kind', `expected envelope kind ${expected}, got ${kind}`);
  }
  const suite = readU16(bytes, 4);
  suiteInfo(suite);
  return { version, kind: kind as Kind, suite, bytes };
}

/** True if the bytes start like one of this module's envelopes. Lets a reader tell old plaintext values apart. */
export function isEnvelope(value: Uint8Array | string): boolean {
  try {
    const bytes = toBytes(value, 'the value');
    return bytes.length >= HEADER_LENGTH && bytes[0] === MAGIC[0] && bytes[1] === MAGIC[1];
  } catch {
    return false;
  }
}
