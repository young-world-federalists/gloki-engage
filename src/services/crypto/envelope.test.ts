import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromHex, fromUtf8, lengthPrefixed, toHex, u16, u32, utf8 } from './bytes.ts';
import { FORMAT_VERSION, Kind, SUITE_GK1, encodeHeader, isEnvelope, parseHeader, suiteInfo, supportedSuites } from './envelope.ts';
import { failsWith, hex, unhex } from './testSupport.ts';

test('the header is magic, version, kind, suite', () => {
  assert.equal(hex(encodeHeader(Kind.Content, SUITE_GK1)), '474b01050001');
  assert.deepEqual(
    { ...parseHeader(unhex('474b01050001')), bytes: undefined },
    { version: FORMAT_VERSION, kind: Kind.Content, suite: SUITE_GK1, bytes: undefined },
  );
});

test('the header parses from ibc-style hex too', () => {
  assert.equal(parseHeader('0x474b01030001').kind, Kind.KeyWrap);
});

test('unknown magic, version, kind and suite are each refused', () => {
  assert.throws(() => parseHeader(unhex('474c01050001')), failsWith('malformed'), 'magic');
  assert.throws(() => parseHeader(unhex('474b0105')), failsWith('malformed'), 'too short');
  assert.throws(() => parseHeader(unhex('474b02050001')), failsWith('unsupported-version'), 'version');
  assert.throws(() => parseHeader(unhex('474b01090001')), failsWith('malformed'), 'kind');
  assert.throws(() => parseHeader(unhex('474b01000001')), failsWith('malformed'), 'kind 0');
  assert.throws(() => parseHeader(unhex('474b01050002')), failsWith('unsupported-suite'), 'suite');
  assert.throws(() => parseHeader(unhex('474b01050000')), failsWith('unsupported-suite'), 'suite 0');
});

test('an envelope of one kind is refused where another is expected', () => {
  assert.throws(() => parseHeader(encodeHeader(Kind.KeyWrap, SUITE_GK1), Kind.Content), failsWith('wrong-kind'));
});

test('the suite registry names the registered HPKE identifiers', () => {
  assert.deepEqual(supportedSuites(), [SUITE_GK1]);
  assert.deepEqual(suiteInfo(SUITE_GK1).hpke, { kem: 0x647a, kdf: 0x0001, aead: 0x0003 });
  assert.throws(() => suiteInfo(0x7777), failsWith('unsupported-suite'));
});

test('isEnvelope tells envelopes from old plaintext values', () => {
  assert.equal(isEnvelope(encodeHeader(Kind.Content, SUITE_GK1)), true);
  assert.equal(isEnvelope(utf8('Hello, a plain old post')), false);
  assert.equal(isEnvelope('not hex at all'), false);
  assert.equal(isEnvelope(new Uint8Array(0)), false);
});

test('hex helpers match the ibc convention and refuse bad input', () => {
  assert.equal(toHex(Uint8Array.of(0, 255, 16)), '0x00ff10');
  assert.equal(hex(fromHex('0x00FF10')), '00ff10');
  assert.equal(hex(fromHex('00ff10')), '00ff10');
  assert.equal(fromHex('0x').length, 0);
  assert.throws(() => fromHex('0x0'), failsWith('invalid-argument'));
  assert.throws(() => fromHex('0xzz'), failsWith('invalid-argument'));
  assert.throws(() => fromHex(' 00'), failsWith('invalid-argument'));
});

test('integers are big-endian and range-checked', () => {
  assert.equal(hex(u16(0x0102)), '0102');
  assert.equal(hex(u32(0x01020304)), '01020304');
  assert.equal(hex(u32(0xffffffff)), 'ffffffff');
  assert.throws(() => u16(0x10000), failsWith('invalid-argument'));
  assert.throws(() => u32(-1), failsWith('invalid-argument'));
  assert.throws(() => u32(1.5), failsWith('invalid-argument'));
});

test('length prefixes keep joined fields apart', () => {
  // "ab" + "c" and "a" + "bc" must not join to the same bytes.
  const one = hex(lengthPrefixed(utf8('ab'))) + hex(lengthPrefixed(utf8('c')));
  const two = hex(lengthPrefixed(utf8('a'))) + hex(lengthPrefixed(utf8('bc')));
  assert.notEqual(one, two);
  assert.throws(() => lengthPrefixed(new Uint8Array(0x10000)), failsWith('invalid-argument'));
});

test('text decoding is strict', () => {
  assert.equal(fromUtf8(utf8('Tuko pamoja 🌍')), 'Tuko pamoja 🌍');
  assert.throws(() => fromUtf8(Uint8Array.of(0xff, 0xfe)), failsWith('malformed'));
});
