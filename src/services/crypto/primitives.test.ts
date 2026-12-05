// Checks that the libraries underneath behave as the standards say, and agree
// with a second, unrelated implementation (OpenSSL, through node:crypto).
// If a dependency update ever changed an algorithm, this is where it shows.
import assert from 'node:assert/strict';
import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { systemRng, utf8 } from './bytes.ts';
import { hex, unhex } from './testSupport.ts';

test('ChaCha20-Poly1305: RFC 8439 section 2.8.2', () => {
  const key = unhex('808182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9f');
  const nonce = unhex('070000004041424344454647');
  const aad = unhex('50515253c0c1c2c3c4c5c6c7');
  const plaintext = utf8("Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.");
  const sealed = chacha20poly1305(key, nonce, aad).encrypt(plaintext);
  assert.equal(hex(sealed.subarray(0, 16)), 'd31a8d34648e60db7b86afbc53ef7ec2');
  assert.equal(hex(sealed.subarray(sealed.length - 16)), '1ae10b594f09e26a7e902ecbd0600691');
});

test('ChaCha20-Poly1305 agrees with OpenSSL on random inputs', () => {
  for (let i = 0; i < 64; i++) {
    const key = randomBytes(32);
    const nonce = randomBytes(12);
    const aad = randomBytes(i);
    const plaintext = randomBytes(i * 17);
    const cipher = createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
    cipher.setAAD(aad, { plaintextLength: plaintext.length });
    const expected = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
    const actual = chacha20poly1305(new Uint8Array(key), new Uint8Array(nonce), new Uint8Array(aad)).encrypt(new Uint8Array(plaintext));
    assert.equal(hex(actual), expected.toString('hex'));
  }
});

test('HKDF-SHA256: RFC 5869 test case 1', () => {
  const okm = hkdf(sha256, unhex('0b'.repeat(22)), unhex('000102030405060708090a0b0c'), unhex('f0f1f2f3f4f5f6f7f8f9'), 42);
  assert.equal(hex(okm), '3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865');
});

test('HKDF-SHA256 agrees with OpenSSL on random inputs', () => {
  for (let i = 0; i < 64; i++) {
    const ikm = randomBytes(32);
    const salt = randomBytes(i % 2 === 0 ? 32 : 0);
    const info = randomBytes(i * 3);
    const length = 1 + ((i * 7) % 96);
    const expected = Buffer.from(hkdfSync('sha256', ikm, salt, info, length)).toString('hex');
    const actual = hkdf(sha256, new Uint8Array(ikm), salt.length ? new Uint8Array(salt) : undefined, new Uint8Array(info), length);
    assert.equal(hex(actual), expected);
  }
});

test('keccak256 is the Ethereum one, as Solidity computes it', () => {
  assert.equal(hex(keccak_256(new Uint8Array(0))), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470');
  assert.equal(hex(keccak_256(utf8('abc'))), '4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45');
});

test('the random source returns fresh bytes of the requested length', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const bytes = systemRng(32);
    assert.equal(bytes.length, 32);
    seen.add(hex(bytes));
  }
  assert.equal(seen.size, 100);
});
