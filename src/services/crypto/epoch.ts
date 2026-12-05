// Epoch secrets: the shared secret of a key ring, and how it reaches devices.
//
// A key ring is a group of devices that share secrets: a community's members,
// one person's own devices, or two people. It is named by the id of the
// contract that holds it. The ring's secret is replaced when someone leaves;
// each replacement is an epoch, numbered from 1.
//
//   key check   = HKDF-SHA256(epoch secret, fixed salt, info = label | suite | ring | epoch)   32 bytes, public
//   key wrap    = header(6) | epoch(4) | HPKE enc(1120) | HPKE ciphertext(48)      1178 bytes
//   epoch link  = header(6) | epoch(4) | salt(32) | commitment(32) | ciphertext(48)  122 bytes
//
// A wrap gives one device the secret of one epoch. A link, stored with epoch
// N, holds the secret of epoch N-1 encrypted under the secret of N, so a
// device with the newest secret can walk back through all history.
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  concat,
  exactBytes,
  lengthPrefixed,
  readU32,
  sameBytes,
  systemRng,
  toBytes,
  toHex,
  u16,
  u32,
  utf8,
  wipe,
  type Rng,
} from './bytes.ts';
import { deviceKeyId, parseDevicePublicKey, parseDeviceSecretKey } from './deviceKey.ts';
import { DEFAULT_SUITE, HEADER_LENGTH, Kind, encodeHeader, parseHeader, suiteInfo } from './envelope.ts';
import { CryptoError } from './errors.ts';
import { openBase, sealBase } from './hpke.ts';
import { assertEpoch, assertRing, assertSecret, open, seal, sealedEpoch } from './sealed.ts';

const KEY_CHECK_LABEL = 'gloki/v1/epoch/key-check';
const KEY_WRAP_LABEL = 'gloki/v1/epoch/key-wrap';
export const EPOCH_LINK_LABEL = 'gloki/v1/epoch/link';
const KEY_CHECK_LENGTH = 32;
// A fixed salt of its own, so the key check can never share an HKDF state with
// an envelope, whatever salt an envelope carries.
const KEY_CHECK_SALT = sha256(utf8('gloki/v1/epoch/key-check/salt'));
const EPOCH_LENGTH = 4;
const EMPTY = new Uint8Array(0);

/** A fresh epoch secret from the platform's random source. */
export function newEpochSecret(rng: Rng = systemRng): Uint8Array {
  const secret = rng(suiteInfo(DEFAULT_SUITE).epochSecret);
  assertSecret(secret, DEFAULT_SUITE);
  return secret;
}

export interface EpochRef {
  /** The key ring's id: the id of the contract that holds it. Bytes or hex. */
  ring: Uint8Array | string;
  epoch: number;
}

/**
 * The public value a device compares an unwrapped secret against. It is safe
 * to store in the clear: it is a one-way function of a random 256-bit secret.
 */
export function epochKeyCheck(input: EpochRef & { secret: Uint8Array; suite?: number }): Uint8Array {
  const ring = toBytes(input.ring, 'the key ring id');
  const suite = input.suite ?? DEFAULT_SUITE;
  assertRing(ring);
  assertEpoch(input.epoch);
  assertSecret(input.secret, suite);
  const info = concat(lengthPrefixed(utf8(KEY_CHECK_LABEL)), u16(suite), lengthPrefixed(ring), u32(input.epoch));
  return hkdf(sha256, input.secret, KEY_CHECK_SALT, info, KEY_CHECK_LENGTH);
}

/** Validates a key check argument before any secret is touched. */
const keyCheckBytes = (keyCheck: Uint8Array | string): Uint8Array => exactBytes(keyCheck, KEY_CHECK_LENGTH, 'the key check');

function verifyKeyCheck(ring: Uint8Array, epoch: number, secret: Uint8Array, suite: number, expected: Uint8Array): void {
  if (!sameBytes(epochKeyCheck({ ring, epoch, secret, suite }), expected)) {
    wipe(secret);
    throw new CryptoError('key-check-failed', `the secret for epoch ${epoch} does not match the key ring's key check`);
  }
}

/** Internal: the HPKE `info` of a key wrap. Exported for the test vectors only. */
export const wrapInfo = (ring: Uint8Array, epoch: number): Uint8Array =>
  concat(lengthPrefixed(utf8(KEY_WRAP_LABEL)), lengthPrefixed(ring), u32(epoch));

export interface WrapInput extends EpochRef {
  secret: Uint8Array;
  /** The recipient device's public key record. */
  recipient: Uint8Array | string;
}

/** Encrypts an epoch secret to one device. Only that device's secret key opens it. */
export async function wrapEpochSecret(input: WrapInput, rng: Rng = systemRng): Promise<Uint8Array> {
  const ring = toBytes(input.ring, 'the key ring id');
  const { suite, key } = parseDevicePublicKey(input.recipient);
  assertRing(ring);
  assertEpoch(input.epoch);
  assertSecret(input.secret, suite);
  const prefix = concat(encodeHeader(Kind.KeyWrap, suite), u32(input.epoch));
  const { enc, ciphertext } = sealBase(key, wrapInfo(ring, input.epoch), prefix, input.secret, rng);
  return concat(prefix, enc, ciphertext);
}

export interface UnwrapInput {
  ring: Uint8Array | string;
  wrap: Uint8Array | string;
  /** This device's secret key record. */
  deviceSecretKey: Uint8Array | string;
  /** The key ring's key check for the wrap's epoch, from the contract. */
  keyCheck: Uint8Array | string;
}

export interface EpochSecret {
  epoch: number;
  secret: Uint8Array;
}

/**
 * Opens a wrap with this device's secret key.
 *
 * A wrap does not say who made it: anyone can seal any 32 bytes to a public
 * key. The key check ties the result to what the rotation published. Whether
 * that rotation is the ring's real one is a separate question, which
 * `KeyRing` answers by requiring each new epoch to continue from one the
 * device already trusts.
 */
export async function unwrapEpochSecret(input: UnwrapInput): Promise<EpochSecret> {
  const ring = toBytes(input.ring, 'the key ring id');
  assertRing(ring);
  const expected = keyCheckBytes(input.keyCheck);
  const { suite, bytes } = parseHeader(input.wrap, Kind.KeyWrap);
  const device = parseDeviceSecretKey(input.deviceSecretKey);
  if (device.suite !== suite) {
    throw new CryptoError('unsupported-suite', 'this wrap was made for a device key of another suite');
  }
  const { encapsulation, epochSecret, tag } = suiteInfo(suite);
  const prefixLength = HEADER_LENGTH + EPOCH_LENGTH;
  if (bytes.length !== prefixLength + encapsulation + epochSecret + tag) {
    throw new CryptoError('malformed', 'the key wrap has the wrong length');
  }
  const epoch = readU32(bytes, HEADER_LENGTH);
  if (epoch < 1) throw new CryptoError('malformed', 'the key wrap names epoch 0');
  const secret = openBase(
    bytes.subarray(prefixLength, prefixLength + encapsulation),
    device.key,
    wrapInfo(ring, epoch),
    bytes.subarray(0, prefixLength),
    bytes.subarray(prefixLength + encapsulation),
  );
  verifyKeyCheck(ring, epoch, secret, suite, expected);
  return { epoch, secret };
}

export interface LinkInput extends EpochRef {
  /** The secret of `epoch`. */
  secret: Uint8Array;
  /** The secret of `epoch - 1`. */
  previousSecret: Uint8Array;
  suite?: number;
}

/** Encrypts the previous epoch's secret under this epoch's secret. */
export function sealEpochLink(input: LinkInput, rng: Rng = systemRng): Uint8Array {
  const suite = input.suite ?? DEFAULT_SUITE;
  if (input.epoch < 2) throw new CryptoError('invalid-argument', 'the first epoch has no previous epoch to link to');
  assertSecret(input.previousSecret, suite);
  return seal(
    {
      kind: Kind.EpochLink,
      label: EPOCH_LINK_LABEL,
      suite,
      ring: toBytes(input.ring, 'the key ring id'),
      epoch: input.epoch,
      secret: input.secret,
      context: EMPTY,
      plaintext: input.previousSecret,
    },
    rng,
  );
}

export interface OpenLinkInput {
  ring: Uint8Array | string;
  link: Uint8Array | string;
  /** The secret of the epoch the link is stored with. */
  secret: Uint8Array;
  /** The key check of the previous epoch, from the contract. */
  keyCheck: Uint8Array | string;
}

/**
 * Internal: opens a link without a key check. For walking a chain whose far
 * end is compared with a secret the device already trusts (see `KeyRing`).
 */
export function openEpochLinkUnchecked(input: Omit<OpenLinkInput, 'keyCheck'>): EpochSecret & { suite: number } {
  const ring = toBytes(input.ring, 'the key ring id');
  const { epoch, suite, bytes } = sealedEpoch(input.link, Kind.EpochLink);
  if (epoch < 2) throw new CryptoError('malformed', 'an epoch link cannot belong to the first epoch');
  const secret = open({ kind: Kind.EpochLink, label: EPOCH_LINK_LABEL, ring, secret: input.secret, context: EMPTY, envelope: bytes });
  if (secret.length !== suiteInfo(suite).epochSecret) {
    throw new CryptoError('decrypt-failed', 'the epoch link does not hold an epoch secret');
  }
  return { epoch: epoch - 1, secret, suite };
}

/** Opens a link and returns the previous epoch's secret, confirmed against that epoch's key check. */
export function openEpochLink(input: OpenLinkInput): EpochSecret {
  const expected = keyCheckBytes(input.keyCheck);
  const { epoch, secret, suite } = openEpochLinkUnchecked(input);
  verifyKeyCheck(toBytes(input.ring, 'the key ring id'), epoch, secret, suite, expected);
  return { epoch, secret };
}

export interface RotationInput {
  ring: Uint8Array | string;
  /** The newest epoch this device holds, or nothing when creating the ring. */
  previous?: EpochSecret;
  /** Public key records of every device that should hold the new secret, the rotating device included. */
  recipients: (Uint8Array | string)[];
}

/** Everything one `rotate` transaction carries, plus the new secret for the caller to keep. */
export interface Rotation {
  epoch: number;
  /** The new epoch secret. Keep it on the device; it is not part of the transaction. */
  secret: Uint8Array;
  keyCheck: Uint8Array;
  /** The link to the previous epoch. Absent for epoch 1. */
  link?: Uint8Array;
  /** One wrap per recipient, in the order given. */
  wraps: { deviceKeyId: Uint8Array; wrap: Uint8Array }[];
}

/**
 * Starts a key ring (no `previous`) or moves it to the next epoch. Rotate
 * after a member is removed, leaving the removed member's devices out of
 * `recipients`.
 */
export async function planRotation(input: RotationInput, rng: Rng = systemRng): Promise<Rotation> {
  const ring = toBytes(input.ring, 'the key ring id');
  assertRing(ring);
  if (input.recipients.length === 0) throw new CryptoError('invalid-argument', 'a rotation needs at least one recipient device');
  const epoch = input.previous ? input.previous.epoch + 1 : 1;
  assertEpoch(epoch);
  const recipients = input.recipients.map((recipient) => toBytes(recipient, 'a recipient device key'));
  const ids = recipients.map((recipient) => deviceKeyId(recipient));
  if (new Set(ids.map(toHex)).size !== ids.length) {
    throw new CryptoError('invalid-argument', 'the same device key is listed twice');
  }
  const secret = newEpochSecret(rng);
  const wraps: Rotation['wraps'] = [];
  for (let i = 0; i < recipients.length; i++) {
    wraps.push({ deviceKeyId: ids[i], wrap: await wrapEpochSecret({ ring, epoch, secret, recipient: recipients[i] }, rng) });
  }
  return {
    epoch,
    secret,
    keyCheck: epochKeyCheck({ ring, epoch, secret }),
    link: input.previous ? sealEpochLink({ ring, epoch, secret, previousSecret: input.previous.secret }, rng) : undefined,
    wraps,
  };
}
