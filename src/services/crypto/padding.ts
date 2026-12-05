// Padding that hides most of a message's length.
//
// A ciphertext is as long as its plaintext, so without padding a server
// learns the exact length of every post. Padmé (Nikitin et al., PETS 2019,
// "Reducing Metadata Leakage from Encrypted Files and Communication with
// PURBs") rounds lengths up so that few distinct lengths remain, at a cost of
// at most about 12%, and less for longer messages. Short messages are also
// padded up to a floor, because Padmé alone leaves the shortest lengths
// (up to 8 bytes) as they are.
//
// The padded plaintext is: a 32-bit length, the content, then zero bytes.
import { concat, readU32, u32 } from './bytes.ts';
import { CryptoError } from './errors.ts';

export type Padding = 'padme' | 'none';

/** No padded plaintext is shorter than this, so one-word answers look alike. */
export const MIN_PADDED_LENGTH = 32;

/** The largest content this module encrypts in one envelope (1 MiB). Contract storage runs out long before. */
export const MAX_CONTENT_LENGTH = 1 << 20;

const LENGTH_PREFIX = 4;

const floorLog2 = (value: number): number => 31 - Math.clz32(value);

/** The Padmé length for `length` bytes. */
export function padmeLength(length: number): number {
  if (!Number.isInteger(length) || length < 0 || length > 0x3fffffff) {
    throw new CryptoError('invalid-argument', 'a length to pad must be a whole number below 2^30');
  }
  if (length < 2) return length;
  const exponent = floorLog2(length);
  const bitsToKeep = floorLog2(exponent) + 1;
  const mask = (1 << (exponent - bitsToKeep)) - 1;
  return (length + mask) & ~mask;
}

/** Frames and pads content before encryption. */
export function pad(content: Uint8Array, padding: Padding = 'padme'): Uint8Array {
  if (content.length > MAX_CONTENT_LENGTH) {
    throw new CryptoError('invalid-argument', `content is limited to ${MAX_CONTENT_LENGTH} bytes per envelope`);
  }
  const framed = LENGTH_PREFIX + content.length;
  const total = padding === 'none' ? framed : Math.max(MIN_PADDED_LENGTH, padmeLength(framed));
  return concat(u32(content.length), content, new Uint8Array(total - framed));
}

/** Reverses `pad`. Runs only on authenticated plaintext, so a failure here means the sender wrote a bad frame. */
export function unpad(padded: Uint8Array): Uint8Array {
  if (padded.length < LENGTH_PREFIX) throw new CryptoError('decrypt-failed', 'the content could not be decrypted');
  const length = readU32(padded, 0);
  if (length > padded.length - LENGTH_PREFIX) throw new CryptoError('decrypt-failed', 'the content could not be decrypted');
  for (let i = LENGTH_PREFIX + length; i < padded.length; i++) {
    if (padded[i] !== 0) throw new CryptoError('decrypt-failed', 'the content could not be decrypted');
  }
  return padded.slice(LENGTH_PREFIX, LENGTH_PREFIX + length);
}
