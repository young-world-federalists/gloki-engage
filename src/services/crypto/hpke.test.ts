import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { unwrapEpochSecret } from './epoch.ts';
import {
  ENCAPSULATION_LENGTH,
  PUBLIC_KEY_LENGTH,
  generateKeyPair,
  keySchedule,
  openBase,
  publicKeyOf,
  sealBase,
} from './hpke.ts';
import { failsWith, flipped, hex, loadVectors, scripted, unhex, type Gk1Vectors } from './testSupport.ts';

interface HpkeVector {
  kem_id: number;
  kdf_id: number;
  aead_id: number;
  info: string;
  ikmE: string;
  skRm: string;
  pkRm: string;
  enc: string;
  shared_secret: string;
  key: string;
  base_nonce: string;
  encryptions: { aad: string; ct: string; nonce: string; pt: string }[];
}

const official = loadVectors<HpkeVector>('hpke-pq-xwing.json');
const gk1 = loadVectors<Gk1Vectors>('gk1.json');
const goSealed = loadVectors<{ wraps: { epoch: number; device: number; wrap: string }[] }>('go-interop.json');

test('the official vector is for the suite this module uses', () => {
  assert.deepEqual([official.kem_id, official.kdf_id, official.aead_id], [0x647a, 0x0001, 0x0003]);
});

test('official vector: the public key follows from the secret key', () => {
  assert.equal(hex(publicKeyOf(unhex(official.skRm))), official.pkRm);
});

test('official vector: key schedule', () => {
  const { key, baseNonce } = keySchedule(unhex(official.shared_secret), unhex(official.info));
  assert.equal(hex(key), official.key);
  assert.equal(hex(baseNonce), official.base_nonce);
});

test('official vector: sealing with the vector randomness gives the vector bytes', () => {
  const first = official.encryptions[0];
  const { enc, ciphertext } = sealBase(
    unhex(official.pkRm),
    unhex(official.info),
    unhex(first.aad),
    unhex(first.pt),
    scripted(unhex(official.ikmE)),
  );
  assert.equal(hex(enc), official.enc);
  assert.equal(hex(ciphertext), first.ct);
});

test('official vector: opening', () => {
  const first = official.encryptions[0];
  const plaintext = openBase(unhex(official.enc), unhex(official.skRm), unhex(official.info), unhex(first.aad), unhex(first.ct));
  assert.equal(hex(plaintext), first.pt);
});

test('official vector: every listed encryption decrypts under the scheduled key', () => {
  const { key, baseNonce } = keySchedule(unhex(official.shared_secret), unhex(official.info));
  official.encryptions.forEach((encryption, sequence) => {
    const nonce = baseNonce.slice();
    nonce[nonce.length - 1] ^= sequence;
    assert.equal(hex(nonce), encryption.nonce);
    const plaintext = chacha20poly1305(key, nonce, unhex(encryption.aad)).decrypt(unhex(encryption.ct));
    assert.equal(hex(plaintext), encryption.pt);
  });
});

test("wraps sealed by Go's standard library open here", async () => {
  assert.equal(goSealed.wraps.length, gk1.wraps.length);
  for (const sealed of goSealed.wraps) {
    const expected = gk1.epochs.find((e) => e.epoch === sealed.epoch)!;
    const { epoch, secret } = await unwrapEpochSecret({
      ring: gk1.ring,
      wrap: sealed.wrap,
      deviceSecretKey: gk1.devices[sealed.device].secret_key,
      keyCheck: expected.key_check,
    });
    assert.equal(epoch, sealed.epoch);
    assert.equal(hex(secret), expected.secret);
  }
});

test('seal then open, with fresh randomness each time', () => {
  const { secretKey, publicKey } = generateKeyPair();
  const info = unhex('01');
  const aad = unhex('02');
  const message = unhex('00112233');
  const a = sealBase(publicKey, info, aad, message);
  const b = sealBase(publicKey, info, aad, message);
  assert.notEqual(hex(a.enc), hex(b.enc));
  assert.notEqual(hex(a.ciphertext), hex(b.ciphertext));
  assert.equal(hex(openBase(a.enc, secretKey, info, aad, a.ciphertext)), hex(message));
  assert.equal(hex(openBase(b.enc, secretKey, info, aad, b.ciphertext)), hex(message));
});

test('opening fails if anything differs', () => {
  const { secretKey, publicKey } = generateKeyPair();
  const other = generateKeyPair();
  const info = unhex('aa');
  const aad = unhex('bb');
  const { enc, ciphertext } = sealBase(publicKey, info, aad, unhex('c0ffee'));
  const fails = failsWith('decrypt-failed');
  assert.throws(() => openBase(enc, other.secretKey, info, aad, ciphertext), fails, 'another key');
  assert.throws(() => openBase(enc, secretKey, unhex('ab'), aad, ciphertext), fails, 'another info');
  assert.throws(() => openBase(enc, secretKey, info, unhex('bc'), ciphertext), fails, 'another aad');
  assert.throws(() => openBase(enc, secretKey, info, aad, flipped(ciphertext, 0)), fails, 'changed ciphertext');
  assert.throws(() => openBase(enc, secretKey, info, aad, flipped(ciphertext, ciphertext.length - 1)), fails, 'changed tag');
  // A changed bit in the ML-KEM part (start) and in the X25519 part (end) of the encapsulation.
  assert.throws(() => openBase(flipped(enc, 0), secretKey, info, aad, ciphertext), fails, 'changed ML-KEM ciphertext');
  assert.throws(() => openBase(flipped(enc, enc.length - 1), secretKey, info, aad, ciphertext), fails, 'changed X25519 share');
});

test('wrong lengths and bad keys are refused before any work', () => {
  const { secretKey, publicKey } = generateKeyPair();
  const empty = new Uint8Array(0);
  assert.throws(() => sealBase(publicKey.subarray(1), empty, empty, empty), failsWith('invalid-argument'));
  assert.throws(() => sealBase(new Uint8Array(PUBLIC_KEY_LENGTH), empty, empty, empty), failsWith('invalid-argument'), 'all-zero key');
  assert.throws(() => openBase(new Uint8Array(ENCAPSULATION_LENGTH - 1), secretKey, empty, empty, new Uint8Array(16)), failsWith('malformed'));
  assert.throws(() => openBase(new Uint8Array(ENCAPSULATION_LENGTH), secretKey, empty, empty, new Uint8Array(15)), failsWith('malformed'));
  assert.throws(() => openBase(new Uint8Array(ENCAPSULATION_LENGTH), secretKey.subarray(1), empty, empty, new Uint8Array(16)), failsWith('invalid-argument'));
});
