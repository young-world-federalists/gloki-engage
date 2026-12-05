// Byte helpers for the content-encryption module. Nothing here is secret-aware
// except `wipe` and `sameBytes`; everything else is plain encoding.
import { equalBytes } from '@noble/ciphers/utils.js';
import { bytesToHex, concatBytes, hexToBytes, randomBytes } from '@noble/hashes/utils.js';
import { CryptoError } from './errors.ts';

/** A source of random bytes. Only tests pass their own. */
export type Rng = (length: number) => Uint8Array;

/** The platform's CSPRNG (`crypto.getRandomValues`). */
export const systemRng: Rng = (length) => randomBytes(length);

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

export const utf8 = (text: string): Uint8Array => encoder.encode(text);

/** Strict UTF-8: bytes that are not valid text are refused, never replaced. */
export function fromUtf8(bytes: Uint8Array): string {
  try {
    return decoder.decode(bytes);
  } catch (err) {
    throw new CryptoError('malformed', 'the decrypted content is not valid UTF-8 text', { cause: err });
  }
}

export const concat = (...parts: Uint8Array[]): Uint8Array => concatBytes(...parts);

function assertUint(value: number, max: number, what: string): void {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new CryptoError('invalid-argument', `${what} must be a whole number from 0 to ${max}`);
  }
}

/** A 16-bit unsigned integer, big-endian. */
export function u16(value: number): Uint8Array {
  assertUint(value, 0xffff, 'a 16-bit value');
  return Uint8Array.of(value >>> 8, value & 0xff);
}

/** A 32-bit unsigned integer, big-endian. */
export function u32(value: number): Uint8Array {
  assertUint(value, 0xffffffff, 'a 32-bit value');
  return Uint8Array.of(value >>> 24, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}

export const readU16 = (bytes: Uint8Array, offset: number): number => (bytes[offset] << 8) | bytes[offset + 1];

export const readU32 = (bytes: Uint8Array, offset: number): number =>
  ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;

/**
 * Length-prefixed bytes: a 16-bit length, then the bytes. Used wherever
 * several fields are joined into one input for a hash or a KDF, so that no
 * two different field lists can produce the same joined bytes.
 */
export function lengthPrefixed(bytes: Uint8Array): Uint8Array {
  if (bytes.length > 0xffff) throw new CryptoError('invalid-argument', 'a context field is longer than 65,535 bytes');
  return concat(u16(bytes.length), bytes);
}

/** `0x`-prefixed lowercase hex, the form ibc uses for Solidity `bytes`. */
export const toHex = (bytes: Uint8Array): string => `0x${bytesToHex(bytes)}`;

/** Parses hex with or without the `0x` prefix. Refuses odd lengths and non-hex characters. */
export function fromHex(hex: string): Uint8Array {
  if (typeof hex !== 'string') throw new CryptoError('invalid-argument', 'expected a hex string');
  const digits = hex.startsWith('0x') || hex.startsWith('0X') ? hex.slice(2) : hex;
  if (digits.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(digits)) {
    throw new CryptoError('invalid-argument', 'expected a hex string with an even number of digits');
  }
  return hexToBytes(digits);
}

/** Accepts bytes or hex, so callers can pass what ibc returned as it is. */
export function toBytes(value: Uint8Array | string, what: string): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (typeof value === 'string') return fromHex(value);
  throw new CryptoError('invalid-argument', `${what} must be bytes or a hex string`);
}

/** Bytes of an exact length, or an error naming the field. */
export function exactBytes(value: Uint8Array | string, length: number, what: string): Uint8Array {
  const bytes = toBytes(value, what);
  if (bytes.length !== length) {
    throw new CryptoError('invalid-argument', `${what} must be ${length} bytes, got ${bytes.length}`);
  }
  return bytes;
}

/** Comparison that takes the same time whether or not the bytes match. */
export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && equalBytes(a, b);

/**
 * Overwrites key material with zeros. Best effort only: JavaScript may have
 * copied the bytes elsewhere, and strings can't be wiped at all.
 */
export function wipe(...arrays: Uint8Array[]): void {
  for (const array of arrays) array.fill(0);
}
