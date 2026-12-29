// Number and byte encodings the ballot shares with the contract and the circuit.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, concatBytes, hexToBytes } from '@noble/hashes/utils.js';
import { BallotError } from './errors.ts';

/** The order of the scalar field of BN254, which every circuit value lives in. */
export const SNARK_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

const WORD = 32;
const MAX_U256 = (1n << 256n) - 1n;

export const keccak = (bytes: Uint8Array): Uint8Array => keccak_256(bytes);
export const concat = (...parts: Uint8Array[]): Uint8Array => concatBytes(...parts);

/** `0x`-prefixed hex, as contracts and the ibc client take bytes. */
export const toHex = (bytes: Uint8Array): string => `0x${bytesToHex(bytes)}`;

export function fromHex(hex: string, what = 'a hex value'): Uint8Array {
  const body = hex.startsWith('0x') ? hex.slice(2) : hex;
  if (body.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(body)) throw new BallotError('malformed', `${what} is not hex`);
  return hexToBytes(body);
}

/** A 256-bit unsigned integer as 32 big-endian bytes (one ABI word). */
export function word(value: bigint): Uint8Array {
  if (value < 0n || value > MAX_U256) throw new BallotError('invalid-argument', 'a value does not fit in 256 bits');
  return hexToBytes(value.toString(16).padStart(WORD * 2, '0'));
}

export const fromWord = (bytes: Uint8Array): bigint => (bytes.length === 0 ? 0n : BigInt(`0x${bytesToHex(bytes)}`));

/**
 * How Semaphore turns a 256-bit value into a circuit signal: keccak256 of its
 * 32 bytes, shifted right by 8 bits so it fits the field. The contract does the
 * same (`_signal`).
 */
export const signal = (value: bigint): bigint => fromWord(keccak(word(value))) >> 8n;

/**
 * `abi.encode(uint256 scope, uint256[] choices, bytes32 salt)`: the bytes a
 * ballot's commitment is the keccak256 of. The contract hashes the same.
 */
export function encodeOpening(scope: bigint, choices: readonly bigint[], salt: Uint8Array): Uint8Array {
  if (salt.length !== WORD) throw new BallotError('invalid-argument', 'a salt is 32 bytes');
  return concat(word(scope), word(BigInt(3 * WORD)), salt, word(BigInt(choices.length)), ...choices.map(word));
}

/**
 * A poll's scope: what its voters' nullifiers are bound to. keccak256 of
 * `abi.encode(string subject, uint256 poll_id)`, shifted right by 8 bits, as
 * the contract works it out (`_scope`). A device works it out too, from the
 * issue it votes on, so no node can hand it another.
 */
export function pollScope(subject: string, pollId: number): bigint {
  const text = utf8(subject);
  const padded = new Uint8Array(Math.ceil(text.length / WORD) * WORD);
  padded.set(text);
  return fromWord(keccak(concat(word(BigInt(2 * WORD)), word(BigInt(pollId)), word(BigInt(text.length)), padded))) >> 8n;
}

const MAX_CHOICE = 0xffffffffn;

/**
 * What gets sealed: the salt, then each choice as 4 big-endian bytes. With the
 * poll's scope, that is everything needed to open the ballot.
 */
export function encodeSealedChoices(choices: readonly bigint[], salt: Uint8Array): Uint8Array {
  if (salt.length !== WORD) throw new BallotError('invalid-argument', 'a salt is 32 bytes');
  const out = new Uint8Array(WORD + 4 * choices.length);
  out.set(salt);
  const view = new DataView(out.buffer);
  choices.forEach((v, i) => {
    if (v < 0n || v > MAX_CHOICE) throw new BallotError('invalid-choices', 'a choice does not fit in 32 bits');
    view.setUint32(WORD + 4 * i, Number(v));
  });
  return out;
}

/** Reads back `encodeSealedChoices` for a poll with `options` options; any other length is refused. */
export function decodeSealedChoices(bytes: Uint8Array, options: number): { choices: bigint[]; salt: Uint8Array } {
  if (bytes.length !== WORD + 4 * options) throw new BallotError('malformed', 'the sealed text is not a ballot for this poll');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const choices = Array.from({ length: options }, (_, i) => BigInt(view.getUint32(WORD + 4 * i)));
  return { choices, salt: bytes.slice(0, WORD) };
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
export const utf8 = (text: string): Uint8Array => encoder.encode(text);
export const fromUtf8 = (bytes: Uint8Array): string => decoder.decode(bytes);

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new BallotError('malformed', 'not base64url text');
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/** One short name for a reading: two that differ in anything have another one. Big whole numbers are read as text. */
export const digestOf = (value: unknown): string =>
  toHex(keccak(utf8(JSON.stringify(value, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)))));
