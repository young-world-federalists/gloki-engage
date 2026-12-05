// Shared by the tests only.
import { readFileSync } from 'node:fs';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import type { Rng } from './bytes.ts';
import { CryptoError, type CryptoErrorCode } from './errors.ts';

export const hex = bytesToHex;
export const unhex = hexToBytes;

/** Reads a JSON file from the vectors folder. */
export const loadVectors = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(`./vectors/${name}`, import.meta.url), 'utf8')) as T;

/** A random source that returns the given values in order and fails on any other request. */
export function scripted(...values: Uint8Array[]): Rng {
  const queue = [...values];
  return (length) => {
    const next = queue.shift();
    if (!next || next.length !== length) throw new Error(`unexpected request for ${length} random bytes`);
    return next.slice();
  };
}

/** For `assert.throws`: the error must be a CryptoError with this code. */
export const failsWith = (code: CryptoErrorCode) => (err: unknown): boolean => err instanceof CryptoError && err.code === code;

/** A copy with one bit flipped at `index`. */
export function flipped(bytes: Uint8Array, index: number): Uint8Array {
  const copy = bytes.slice();
  copy[index] ^= 0x01;
  return copy;
}

export interface Gk1Vectors {
  suite: number;
  ring: string;
  devices: { seed: string; secret_key: string; public_key: string; device_key_id: string }[];
  epochs: { epoch: number; secret: string; key_check: string }[];
  wraps: { epoch: number; device: number; encapsulation_randomness: string; hpke_info: string; hpke_aad: string; wrap: string }[];
  links: { epoch: number; salt: string; info: string; key: string; nonce: string; commitment: string; link: string }[];
  content: {
    name: string;
    epoch: number;
    context: { contract: string; scope: string; author: string; ref: string };
    plaintext: string;
    padding: 'padme' | 'none';
    salt: string;
    padded_plaintext: string;
    info: string;
    key: string;
    nonce: string;
    commitment: string;
    envelope: string;
  }[];
}
