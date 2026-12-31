// What a failed write says about itself, and what a form does next.
//   node --test src/services/lostAnswer.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TFunction } from '../i18n';
import { coded, errorKind, errorText } from './errorText.ts';
import { failureText, settleWrite, writeOutcome } from './lostAnswer.ts';

const t = ((_key: string, words: string) => words) as unknown as TFunction;
const NOW = { pausesMs: [0, 0] };
const REFUSED = 'no host answered: host https://sam.example: Post "https://sam.example/ibc/app/0xSAM/0x1?action=a2a_consent": dial tcp 1.2.3.4:443: connect: connection refused';
const DEADLINE = 'no host answered: host https://sam.example: Post "https://sam.example/ibc/app/0xSAM/0x1?action=a2a_consent": context deadline exceeded';
const quiet = async <T>(work: () => Promise<T>): Promise<T> => {
  const was = console.error;
  console.error = () => {};
  try {
    return await work();
  } finally {
    console.error = was;
  }
};

test('a write that never reached the ledger is certain', () => {
  for (const err of [
    coded('only the author may do this', 'refused'),
    new Error('wrapped', { cause: coded('x', 'refused') }),
    coded('Your browser blocked the approval window of your node. Click again to continue.', 'blocked'),
    // The same words as a window closed on the node's page, but nothing had been opened.
    coded('the approval window was closed', 'dismissed'),
    coded('Not signed in to a node', 'signed-out'),
    new Error('the user denied'),
    new Error('the user did not approve'),
    new Error('execution reverted: only the author'),
    new Error('deploy failed: execution reverted'),
    new Error('The call needs the user'),
    new Error(REFUSED),
  ]) assert.equal(writeOutcome(err), 'notWritten', err.message);
});

test('a write whose answer was lost, or that says nothing known, may have happened', () => {
  for (const err of [
    new Error('no result for request 0xabc'),
    new Error('the approval window was closed'),
    coded('Failed to fetch', 'unreachable'),
    new TypeError('Failed to fetch'),
    new Error(DEADLINE),
    new Error(`${REFUSED}\nhost https://ann.example: Post "https://ann.example/x": EOF`),
    new Error('Unexpected end of JSON input'),
    'something',
    undefined,
  ]) assert.equal(writeOutcome(err), 'maybeWritten', String(err));
});

test('a write that certainly did not happen is not looked for', async () => {
  let looks = 0;
  const settled = await settleWrite(new Error('the user denied'), async () => { looks++; return 'x'; }, NOW);
  assert.deepEqual([settled, looks], [{ state: 'notSaved' }, 0]);
});

test('a lost answer: there, there a moment later, not there, or nobody knows', async () => {
  const lost = new Error('no result for request 0xabc');
  assert.deepEqual(await settleWrite(lost, async () => ({ id: '7' }), NOW), { state: 'saved', item: { id: '7' } });
  let looks = 0;
  assert.deepEqual(await settleWrite(lost, async () => (++looks === 3 ? 'late' : null), NOW), { state: 'saved', item: 'late' });
  assert.deepEqual(await settleWrite(lost, async () => null, NOW), { state: 'notSaved' });
  const fails = async () => { throw new Error('Failed to fetch'); };
  assert.deepEqual(await quiet(() => settleWrite(lost, fails, NOW)), { state: 'unknown' });
  // Not there at first, then no answer: it may have landed since.
  let n = 0;
  assert.deepEqual(await quiet(() => settleWrite(lost, async () => (n++ ? fails() : null), NOW)), { state: 'unknown' });
  // A read that never answers does not hold the form for ever.
  assert.deepEqual(await quiet(() => settleWrite(lost, () => new Promise<null>(() => {}), { pausesMs: [], lookMs: 5 })), { state: 'unknown' });
});

test('the words: try again only when it is not there', () => {
  const lost = new Error('no result for request 0xabc');
  const closed = new Error('the approval window was closed');
  assert.doesNotMatch(errorText(lost, t), /did not go through|try again/i);
  assert.equal(failureText({ state: 'unknown' }, lost, t), 'We could not confirm that this was saved. Look before you send it again.');
  assert.equal(failureText({ state: 'notSaved' }, lost, t), 'That did not go through. Try again.');
  assert.equal(failureText({ state: 'notSaved' }, closed, t), 'That did not go through. Try again.');
  assert.match(failureText({ state: 'notSaved' }, new Error('the user denied'), t), /did not approve/);
});

test('a node that is away is not the network refusing (seam-3)', () => {
  assert.equal(errorKind(new Error(REFUSED)), 'network');
  assert.equal(errorKind(new Error(DEADLINE)), 'network');
  assert.equal(errorKind(coded('only the author may do this', 'refused')), 'refused');
  assert.equal(errorKind(new Error('no such contract')), 'notFound');
  assert.equal(errorKind(new Error('The join was refused')), 'refused');
});
