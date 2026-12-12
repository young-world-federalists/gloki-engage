import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HANDIN_RULES, collectionFor, decodePassCode, encodePassCode, handinPublicKey, isHandinKey, isPassCode, isPassedBallot,
  lastCollection, newHandinKey, onLedgerBy, openPassed, openerTurn, sealForBox, shuffled,
} from './handin.ts';
import { fromBase64Url, toBase64Url } from './encoding.ts';

const CONTRACT = `0x${'ab'.repeat(32)}`;
const CODE = `gloki-ballot-2.${'x'.repeat(2171)}`;

test('a ballot sealed to a box opens there and nowhere else', () => {
  const a = newHandinKey();
  const b = newHandinKey();
  assert.ok(isHandinKey(a.publicKey));
  assert.equal(handinPublicKey(a.secretKey), a.publicKey);
  const passed = sealForBox(CONTRACT, 1, 'https://a.example/', a.publicKey, CODE);
  assert.ok(isPassedBallot(passed));
  assert.equal(passed.to, 'https://a.example');
  assert.equal(openPassed(a.secretKey, passed), CODE);
  assert.equal(openPassed(b.secretKey, passed), null);
  assert.ok(!passed.sealed.includes('gloki-ballot-2'));
});

test('a seal cannot be moved to another poll, ballot or box, or altered', () => {
  const a = newHandinKey();
  const passed = sealForBox(CONTRACT, 1, 'https://a.example', a.publicKey, CODE);
  assert.equal(openPassed(a.secretKey, { ...passed, poll_id: 2 }), null);
  assert.equal(openPassed(a.secretKey, { ...passed, contract: `0x${'cd'.repeat(32)}` }), null);
  assert.equal(openPassed(a.secretKey, { ...passed, to: 'https://b.example' }), null);
  const bytes = fromBase64Url(passed.sealed);
  bytes[bytes.length - 1] ^= 1;
  assert.equal(openPassed(a.secretKey, { ...passed, sealed: toBase64Url(bytes) }), null);
  assert.equal(openPassed(a.secretKey, { ...passed, sealed: 'AAAA' }), null);
});

test('sealed ballots of different length look the same size, and two seals of one ballot differ', () => {
  const a = newHandinKey();
  const one = sealForBox(CONTRACT, 1, 'https://a.example', a.publicKey, CODE);
  const two = sealForBox(CONTRACT, 1, 'https://a.example', a.publicKey, CODE.slice(0, 2090));
  const again = sealForBox(CONTRACT, 1, 'https://a.example', a.publicKey, CODE);
  assert.equal(one.sealed.length, two.sealed.length);
  assert.notEqual(one.sealed, again.sealed);
});

test('the longest ballot code still seals to something a box takes', () => {
  const a = newHandinKey();
  const longest = sealForBox(CONTRACT, 1, 'https://a.example', a.publicKey, `gloki-ballot-2.${'x'.repeat(8192 - 15)}`);
  assert.equal(isPassedBallot(longest), true);
  assert.equal(isPassedBallot({ ...longest, sealed: `${longest.sealed}${'A'.repeat(200)}` }), false);
});

test('a sealed ballot travels as one line of text', () => {
  const a = newHandinKey();
  const passed = sealForBox(CONTRACT, 3, 'https://a.example', a.publicKey, CODE);
  const line = encodePassCode(passed);
  assert.ok(isPassCode(`  ${line}\n`));
  assert.ok(!isPassCode(CODE));
  assert.deepEqual(decodePassCode(` ${line} `), passed);
  assert.throws(() => decodePassCode(CODE), /not a sealed ballot/);
  assert.throws(() => decodePassCode('gloki-ballot-pass-1.e30'), /not a sealed ballot/);
  assert.ok(!isPassedBallot({ ...passed, to: 'javascript:alert(1)' }));
  assert.ok(!isPassedBallot({ ...passed, poll_id: 0 }));
  assert.ok(!isPassedBallot({ ...passed, sealed: 'x'.repeat(20000) }));
  assert.throws(() => sealForBox(CONTRACT, 1, 'https://a.example', 'AAAA', CODE), /hand-in key/);
});

test('collections are a period apart, counted back from the last', () => {
  const closes = 1_000_000;
  const last = lastCollection(closes);
  assert.equal(last, closes - HANDIN_RULES.margin);
  assert.equal(collectionFor(closes, last - 1), last);
  assert.equal(collectionFor(closes, last - HANDIN_RULES.period), last - HANDIN_RULES.period);
  assert.equal(collectionFor(closes, last - HANDIN_RULES.period - 1), last - HANDIN_RULES.period);
  assert.equal(collectionFor(closes, last - HANDIN_RULES.period + 1), last);
  // After the last collection nothing waits.
  assert.equal(collectionFor(closes, last + 5), last + 5);
  assert.equal(onLedgerBy(closes, last - 5000), last + HANDIN_RULES.grace);
  assert.equal(onLedgerBy(closes, last + 30), last + 30 + HANDIN_RULES.grace);
});

test('an opener looks once after each collection, and hands in whatever it holds after the last', () => {
  const rules = { period: 100, margin: 50, grace: 10, least: 3 };
  const closes = 1000;
  // Collections at 950, 850, 750...; the opener looks at 760, 860, 960.
  assert.equal(openerTurn(closes, 800, 0, rules), 'enough');
  assert.equal(openerTurn(closes, 800, 761, rules), 'wait');
  assert.equal(openerTurn(closes, 859, 761, rules), 'wait');
  assert.equal(openerTurn(closes, 860, 761, rules), 'enough');
  assert.equal(openerTurn(closes, 900, 861, rules), 'wait');
  assert.equal(openerTurn(closes, 959, 861, rules), 'wait');
  assert.equal(openerTurn(closes, 960, 861, rules), 'all');
  assert.equal(openerTurn(closes, 990, 961, rules), 'all');
});

test('a shuffle keeps every item, and reaches every order', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 400; i++) {
    const out = shuffled([1, 2, 3]);
    assert.deepEqual([...out].sort(), [1, 2, 3]);
    seen.add(out.join(''));
  }
  assert.equal(seen.size, 6);
});
