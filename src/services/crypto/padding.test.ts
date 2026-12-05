import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_CONTENT_LENGTH, MIN_PADDED_LENGTH, pad, padmeLength, unpad } from './padding.ts';
import { failsWith, hex } from './testSupport.ts';

/** Padmé straight from the paper's definition, with BigInt so it shares no code with the module. */
function padmeReference(length: number): number {
  if (length < 2) return length;
  const L = BigInt(length);
  const E = BigInt(L.toString(2).length - 1);
  const S = BigInt(E.toString(2).length);
  const mask = (1n << (E - S)) - 1n;
  return Number((L + mask) & ~mask);
}

test('Padmé matches the definition for every length up to 100,000 and some large ones', () => {
  for (let length = 0; length <= 100_000; length++) assert.equal(padmeLength(length), padmeReference(length), `length ${length}`);
  for (const length of [1 << 20, (1 << 20) + 1, (1 << 24) - 1, (1 << 29) + 12345, 0x3fffffff]) {
    assert.equal(padmeLength(length), padmeReference(length), `length ${length}`);
  }
});

test('Padmé worked examples', () => {
  assert.equal(padmeLength(9), 10);
  assert.equal(padmeLength(1000), 1024);
  assert.equal(padmeLength(1_000_000), 1_015_808);
});

test('Padmé never shrinks, never adds more than 12%, and leaves few distinct lengths', () => {
  const distinct = new Set<number>();
  for (let length = 2; length <= 65_536; length++) {
    const padded = padmeLength(length);
    assert.ok(padded >= length);
    assert.ok(padded - length <= length * 0.12, `overhead at ${length}`);
    assert.equal(padmeLength(padded), padded, 'padding twice changes nothing');
    distinct.add(padded);
  }
  assert.ok(distinct.size < 250, `65,535 lengths collapse to ${distinct.size}`);
});

test('pad frames the content and unpad returns it', () => {
  for (const length of [0, 1, 5, 27, 28, 29, 100, 1000, 4096, 70_000]) {
    const content = new Uint8Array(length).fill(0xab);
    const padded = pad(content);
    assert.equal(padded.length, Math.max(MIN_PADDED_LENGTH, padmeLength(length + 4)));
    assert.equal(hex(unpad(padded)), hex(content));
    const exact = pad(content, 'none');
    assert.equal(exact.length, length + 4);
    assert.equal(hex(unpad(exact)), hex(content));
  }
});

test('short contents all pad to the same length', () => {
  const lengths = new Set([0, 1, 2, 3, 10, 20, 28].map((n) => pad(new Uint8Array(n)).length));
  assert.deepEqual([...lengths], [MIN_PADDED_LENGTH]);
});

test('bad frames are refused', () => {
  const fails = failsWith('decrypt-failed');
  assert.throws(() => unpad(new Uint8Array(3)), fails, 'shorter than the length field');
  assert.throws(() => unpad(Uint8Array.of(0, 0, 0, 5, 1, 2)), fails, 'length beyond the frame');
  assert.throws(() => unpad(Uint8Array.of(0, 0, 0, 1, 7, 0, 9)), fails, 'non-zero padding');
  assert.throws(() => unpad(Uint8Array.of(0xff, 0xff, 0xff, 0xff, 0)), fails, 'huge length');
});

test('content over the size limit is refused', () => {
  assert.throws(() => pad(new Uint8Array(MAX_CONTENT_LENGTH + 1)), failsWith('invalid-argument'));
  assert.equal(unpad(pad(new Uint8Array(MAX_CONTENT_LENGTH))).length, MAX_CONTENT_LENGTH);
  assert.throws(() => padmeLength(-1), failsWith('invalid-argument'));
  assert.throws(() => padmeLength(2 ** 31), failsWith('invalid-argument'));
});
