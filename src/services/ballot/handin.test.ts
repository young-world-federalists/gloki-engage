import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HANDIN_RULES, collectionFor, decodePassCode, encodePassCode, handinPublicKey, isHandinKey, isPassCode, isPassedBallot,
  agreement, envelopeHash, lastCollection, newHandinKey, onLedgerBy, openPassed, openerTurn, sealForBox, shuffled, ticketMessage, ticketScope, ticketsFor, voteDigest,
} from './handin.ts';
import { fromBase64Url, pollScope, toBase64Url } from './encoding.ts';
import type { Poll } from './ballot.ts';
import type { PassedBallot } from './handin.ts';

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

const POLL: Poll = {
  id: 1, kind: 'quadratic', options: 2, labels: ['a', 'b'], credits: 9, min_roll: 3, closes_at: 2_000_000_000, opening_ends_at: 2_000_090_000,
  scope: pollScope('0xissue', 1), timelock: { chain: { hash: 'h' }, round: 7, sources: [], boxes: [] } as unknown as Poll['timelock'],
};

test('a poll\'s scope comes from its subject and number alone, and differs between them', () => {
  assert.equal(pollScope('0xissue', 1), pollScope('0xissue', 1));
  assert.notEqual(pollScope('0xissue', 1), pollScope('0xissue', 2));
  assert.notEqual(pollScope('0xissue', 1), pollScope('0xother', 1));
  assert.ok(pollScope('x'.repeat(100), 1) < 1n << 248n);
});

test('the vote digest changes with anything a ballot is made for', () => {
  const d = voteDigest(CONTRACT, POLL, 5n, '0xissue');
  assert.equal(d, voteDigest(CONTRACT.toUpperCase().replace('0X', '0x'), POLL, 5n, '0xissue'));
  for (const other of [
    voteDigest(CONTRACT, POLL, 6n, '0xissue'),
    voteDigest(CONTRACT, { ...POLL, scope: POLL.scope + 1n }, 5n, '0xissue'),
    voteDigest(CONTRACT, { ...POLL, labels: ['b', 'a'] }, 5n, '0xissue'),
    voteDigest(CONTRACT, { ...POLL, closes_at: POLL.closes_at + 1 }, 5n, '0xissue'),
    voteDigest(CONTRACT, POLL, 5n, '0xother'),
  ]) assert.notEqual(other, d);
});

test('a device votes only when every box that answers read the vote as it did', () => {
  assert.equal(agreement(['0x1', '0x1'], '0x1'), 'agree');
  assert.equal(agreement(['0x1', null], '0x1'), 'agree');
  assert.equal(agreement(['0x1', '0x2'], '0x1'), 'differ');
  assert.equal(agreement([null, '0x2'], '0x1'), 'differ');
  assert.equal(agreement([null, null], '0x1'), 'unknown');
});

test('a ticket has a scope of its own and covers exactly the sealed texts it names', () => {
  assert.notEqual(ticketScope(POLL.scope), POLL.scope);
  const h1 = envelopeHash('aaa');
  const h2 = envelopeHash('bbb');
  assert.notEqual(ticketMessage([h1, h2]), ticketMessage([h2, h1]));
  assert.notEqual(ticketMessage([h1]), ticketMessage([h1, h2]));
});

test('a device makes one ticket per box, and none names the text sealed to the box that gets it', async () => {
  // Two boxes, as a device seals: the text box A carries is sealed to B, and the text B carries is sealed to A.
  const a = newHandinKey();
  const b = newHandinKey();
  const A = 'https://box-a.example';
  const B = 'https://box-b.example';
  const sealed: Record<string, PassedBallot> = {
    [A]: sealForBox(CONTRACT, 1, B, b.publicKey, CODE),
    [B]: sealForBox(CONTRACT, 1, A, a.publicKey, CODE),
  };
  const messages: bigint[] = [];
  const out = await ticketsFor(sealed, async (message) => {
    messages.push(message);
    return { root: 1n, nullifier: 2n, points: Array(8).fill(3n) };
  });
  for (const [carrier, other] of [[A, B], [B, A]]) {
    const ticket = out[carrier].ticket!;
    // The carrier's own text, alone: what the box checks (box.mjs, pass).
    assert.deepEqual(ticket.envelopes, [envelopeHash(sealed[carrier].sealed)]);
    // What the carrier will see arrive through the other box, sealed to itself, is not in its ticket:
    // it cannot tie that text to the address this ticket came from.
    assert.ok(!ticket.envelopes.includes(envelopeHash(sealed[other].sealed)));
    assert.ok(isPassedBallot(out[carrier]));
    assert.equal(out[carrier].sealed, sealed[carrier].sealed);
  }
  // One proof per carrier, each bound to that carrier's text alone.
  assert.deepEqual(messages, [A, B].map((c) => ticketMessage([envelopeHash(sealed[c].sealed)])));
  assert.notEqual(messages[0], messages[1]);
  // And the box that opens a text still can: the fix changes tickets, not seals.
  assert.equal(openPassed(a.secretKey, out[B]), CODE);
  assert.equal(openPassed(b.secretKey, out[B]), null);
});

test('a sealed ballot carries its ticket through a pass code; a malformed ticket is refused', () => {
  const a = newHandinKey();
  const passed = sealForBox(CONTRACT, 1, 'https://a.example', a.publicKey, CODE);
  const ticket = { root: '1', nullifier: '2', points: Array(8).fill('3'), envelopes: [envelopeHash(passed.sealed)] };
  assert.deepEqual(decodePassCode(encodePassCode({ ...passed, ticket })).ticket, ticket);
  assert.ok(!isPassedBallot({ ...passed, ticket: { ...ticket, points: ['1'] } }));
  assert.ok(!isPassedBallot({ ...passed, ticket: { ...ticket, envelopes: ['nothex'] } }));
});
