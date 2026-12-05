import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { utf8 } from './bytes.ts';
import {
  CONTENT_LABEL,
  contentEpoch,
  decryptContent,
  decryptText,
  encodeContext,
  encryptContent,
  encryptText,
  type ContentContext,
} from './content.ts';
import { Kind, SUITE_GK1, encodeHeader } from './envelope.ts';
import { newEpochSecret, sealEpochLink } from './epoch.ts';
import { MIN_PADDED_LENGTH, pad } from './padding.ts';
import { SEALED_OVERHEAD, derive, infoFor } from './sealed.ts';
import { failsWith, flipped, hex, unhex } from './testSupport.ts';

const ring = unhex('11'.repeat(32));
const context: ContentContext = {
  contract: unhex('22'.repeat(32)),
  scope: 'post',
  author: '0x86D637BcBc56F0Dba2b0B5398B4446b5e5330851',
  ref: utf8('thread:1'),
};
const fails = failsWith('decrypt-failed');

test('content round-trips, for sizes around every boundary', () => {
  const secret = newEpochSecret();
  for (const length of [0, 1, 27, 28, 29, 63, 64, 65, 255, 256, 1000, 5000, 65_536]) {
    const plaintext = new Uint8Array(length).map((_, i) => i * 7);
    const envelope = encryptContent({ ring, epoch: 3, secret, context, plaintext });
    assert.equal(contentEpoch(envelope), 3);
    assert.equal(hex(decryptContent({ ring, secret, context, envelope })), hex(plaintext));
  }
});

test('text round-trips, including non-Latin text', () => {
  const secret = newEpochSecret();
  const text = 'Maji safi kwanza. L’eau d’abord. 水 💧';
  const envelope = encryptText({ ring, epoch: 1, secret, context, text });
  assert.equal(decryptText({ ring, secret, context, envelope }), text);
});

test('decryption accepts the envelope and ids as ibc-style hex', () => {
  const secret = newEpochSecret();
  const envelope = encryptText({ ring: `0x${'11'.repeat(32)}`, epoch: 1, secret, context, text: 'hello' });
  const asHex = `0x${hex(envelope)}`;
  const lowercaseAuthor = { ...context, author: (context.author as string).toLowerCase() };
  assert.equal(decryptText({ ring, secret, context: lowercaseAuthor, envelope: asHex }), 'hello');
});

test('the same content encrypts differently every time', () => {
  const secret = newEpochSecret();
  const a = encryptText({ ring, epoch: 1, secret, context, text: 'same words' });
  const b = encryptText({ ring, epoch: 1, secret, context, text: 'same words' });
  assert.notEqual(hex(a), hex(b));
  assert.equal(a.length, b.length);
});

test('the envelope adds 90 bytes and hides short lengths', () => {
  const secret = newEpochSecret();
  assert.equal(SEALED_OVERHEAD, 90);
  const yes = encryptText({ ring, epoch: 1, secret, context, text: 'Yes' });
  const no = encryptText({ ring, epoch: 1, secret, context, text: 'Absolutely not' });
  assert.equal(yes.length, MIN_PADDED_LENGTH + SEALED_OVERHEAD);
  assert.equal(no.length, yes.length);
  const exact = encryptText({ ring, epoch: 1, secret, context, text: 'Yes', padding: 'none' });
  assert.equal(exact.length, 3 + 4 + SEALED_OVERHEAD);
});

test('the plaintext does not appear in the envelope', () => {
  const secret = newEpochSecret();
  const text = 'a recognisable sentence that must not leak';
  const envelope = encryptText({ ring, epoch: 1, secret, context, text });
  assert.equal(Buffer.from(envelope).includes(Buffer.from(text)), false);
});

test('a changed bit anywhere in the envelope is detected', () => {
  const secret = newEpochSecret();
  const envelope = encryptText({ ring, epoch: 2, secret, context, text: 'every byte counts' });
  for (let index = 0; index < envelope.length; index++) {
    assert.throws(
      () => decryptContent({ ring, secret, context, envelope: flipped(envelope, index) }),
      (err: unknown) => err instanceof Error && err.name === 'CryptoError',
      `byte ${index}`,
    );
  }
});

test('truncated and extended envelopes are refused', () => {
  const secret = newEpochSecret();
  const envelope = encryptText({ ring, epoch: 2, secret, context, text: 'whole or nothing' });
  assert.throws(() => decryptContent({ ring, secret, context, envelope: envelope.subarray(0, envelope.length - 1) }), fails);
  assert.throws(() => decryptContent({ ring, secret, context, envelope: envelope.subarray(0, 60) }), failsWith('malformed'));
  const extended = new Uint8Array(envelope.length + 1);
  extended.set(envelope);
  assert.throws(() => decryptContent({ ring, secret, context, envelope: extended }), fails);
});

test('the wrong secret, ring or epoch fails', () => {
  const secret = newEpochSecret();
  const envelope = encryptText({ ring, epoch: 2, secret, context, text: 'for this ring only' });
  assert.throws(() => decryptContent({ ring, secret: newEpochSecret(), context, envelope }), fails, 'secret');
  assert.throws(() => decryptContent({ ring: unhex('12'.repeat(32)), secret, context, envelope }), fails, 'ring');
  // Relabelling the epoch in the clear header must not work either.
  const relabelled = envelope.slice();
  relabelled[9] = 3;
  assert.throws(() => decryptContent({ ring, secret, context, envelope: relabelled }), fails, 'epoch');
});

test('content is bound to its author, contract, scope and reference', () => {
  const secret = newEpochSecret();
  const envelope = encryptText({ ring, epoch: 1, secret, context, text: 'mine, here, as a post' });
  const variants: [string, ContentContext][] = [
    ['another author', { ...context, author: '0x' + '99'.repeat(20) }],
    ['another contract', { ...context, contract: unhex('23'.repeat(32)) }],
    ['another scope', { ...context, scope: 'profile' }],
    ['another reference', { ...context, ref: utf8('thread:2') }],
    ['no reference', { ...context, ref: new Uint8Array(0) }],
  ];
  for (const [name, other] of variants) {
    assert.throws(() => decryptContent({ ring, secret, context: other, envelope }), fails, name);
  }
});

test('context fields cannot be shifted into each other', () => {
  const secret = newEpochSecret();
  const a: ContentContext = { ...context, scope: 'post', ref: utf8('ab') };
  const b: ContentContext = { ...context, scope: 'posta', ref: utf8('b') };
  const envelope = encryptText({ ring, epoch: 1, secret, context: a, text: 'x' });
  assert.throws(() => decryptContent({ ring, secret, context: b, envelope }), fails);
});

test('an epoch link is not accepted as content, nor content of another kind', () => {
  const secret = newEpochSecret();
  const link = sealEpochLink({ ring, epoch: 2, secret, previousSecret: newEpochSecret() });
  assert.throws(() => decryptContent({ ring, secret, context, envelope: link }), failsWith('wrong-kind'));
  // Same bytes with the kind relabelled: the kind is part of the key derivation, so it fails.
  const relabelled = link.slice();
  relabelled.set(encodeHeader(Kind.Content, SUITE_GK1));
  assert.throws(() => decryptContent({ ring, secret, context, envelope: relabelled }), fails);
});

test('an envelope opens under one key only (key commitment)', () => {
  // ChaCha20-Poly1305 alone does not commit to its key. This builds the
  // envelope an attacker would want: its tag is valid under `second`, but the
  // commitment it carries belongs to `first`. Without the commitment check it
  // would decrypt under `second`; with it, it must not.
  const first = newEpochSecret();
  const second = newEpochSecret();
  const honest = encryptText({ ring, epoch: 1, secret: first, context, text: 'one meaning' });
  const header = honest.subarray(0, 6);
  const salt = honest.subarray(10, 42);
  const commitmentOfFirst = honest.subarray(42, 74);
  const prefix = honest.subarray(0, 74);
  const info = infoFor(CONTENT_LABEL, header, 1, ring, encodeContext(context));
  const underSecond = derive(second, salt, info);
  assert.notEqual(hex(underSecond.commitment), hex(commitmentOfFirst));
  const padded = pad(utf8('another meaning'));
  const ciphertext = chacha20poly1305(underSecond.key, underSecond.nonce, prefix).encrypt(padded);
  const forged = new Uint8Array(prefix.length + ciphertext.length);
  forged.set(prefix);
  forged.set(ciphertext, prefix.length);

  // The cipher itself accepts the forgery under the second key...
  assert.equal(hex(chacha20poly1305(underSecond.key, underSecond.nonce, prefix).decrypt(ciphertext)), hex(padded));
  // ...and the module refuses it, under either key, without reaching the cipher.
  for (const secret of [first, second]) {
    try {
      decryptContent({ ring, secret, context, envelope: forged });
      assert.fail('the forged envelope must not decrypt');
    } catch (err) {
      assert.ok(fails(err));
      if (secret === second) assert.equal((err as Error).cause, undefined, 'refused by the commitment, not by the cipher');
    }
  }
  assert.equal(decryptText({ ring, secret: first, context, envelope: honest }), 'one meaning');
});

test('bad arguments are refused with a clear code', () => {
  const secret = newEpochSecret();
  const bad = failsWith('invalid-argument');
  const plaintext = utf8('x');
  assert.throws(() => encryptContent({ ring, epoch: 0, secret, context, plaintext }), bad, 'epoch 0');
  assert.throws(() => encryptContent({ ring, epoch: 1.5, secret, context, plaintext }), bad, 'fractional epoch');
  assert.throws(() => encryptContent({ ring, epoch: 1, secret: secret.subarray(1), context, plaintext }), bad, 'short secret');
  assert.throws(() => encryptContent({ ring: new Uint8Array(0), epoch: 1, secret, context, plaintext }), bad, 'empty ring');
  assert.throws(() => encryptContent({ ring, epoch: 1, secret, context: { ...context, author: '0x1234' }, plaintext }), bad, 'short author');
  assert.throws(() => encryptContent({ ring, epoch: 1, secret, context: { ...context, scope: '' }, plaintext }), bad, 'empty scope');
  assert.throws(() => encryptContent({ ring, epoch: 1, secret, context, plaintext, suite: 9 }), failsWith('unsupported-suite'));
  assert.throws(() => encryptContent({ ring, epoch: 1, secret, context, plaintext: 'text' as unknown as Uint8Array }), bad, 'string plaintext');
  assert.throws(() => encryptContent({ ring, epoch: 1, secret, context: undefined as unknown as ContentContext, plaintext }), bad, 'no context');
  assert.throws(() => encryptContent({ ring, epoch: 1, secret, context: { ...context, ref: undefined as unknown as Uint8Array }, plaintext }), bad, 'no ref');
  assert.throws(() => decryptContent({ ring, secret, context: null as unknown as ContentContext, envelope: new Uint8Array(200) }), failsWith('invalid-argument'), 'null context');
});

test('decrypted bytes that are not text are refused by decryptText', () => {
  const secret = newEpochSecret();
  const envelope = encryptContent({ ring, epoch: 1, secret, context, plaintext: Uint8Array.of(0xff, 0xfe, 0xfd) });
  assert.throws(() => decryptText({ ring, secret, context, envelope }), failsWith('malformed'));
});
