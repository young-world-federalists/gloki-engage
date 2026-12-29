// node --test src/components/collaboration/flows/voting/openBallot.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heartsToShow, heartsUnsent, newestRead, unsentAtClose, votedAmong } from './openBallot.ts';

test('a vote sent from another device shows the hearts it gave, not this screen\'s', () => {
  assert.deepEqual(heartsToShow({ 2: 16 }, {}), { 2: 4 });
  assert.deepEqual(heartsToShow({ 1: 9 }, { 2: 2 }), { 1: 3 });
});

test('before the vote, the hearts set on this screen', () => {
  assert.deepEqual(heartsToShow({}, { 1: 3, 2: 0 }), { 1: 3 });
});

test('a slow read that lands last does not undo a newer one', () => {
  const reads = newestRead();
  const slow = reads.start();
  const quick = reads.start();
  assert.equal(reads.lands(quick), true);
  assert.equal(reads.lands(slow), false);
  assert.equal(reads.lands(reads.start()), true);
});

test('reads that land in order all count, also while a later one is on its way', () => {
  const reads = newestRead();
  const first = reads.start();
  const second = reads.start();
  assert.equal(reads.lands(first), true);
  assert.equal(reads.lands(second), true);
});

test('hearts left on the ballot across the close are said on the Result, but never to someone whose ballot went in', () => {
  const left = heartsUnsent({ 1: 3 }, false);
  assert.equal(left, true);
  assert.equal(heartsUnsent({ 1: 0 }, false), false);
  assert.equal(heartsUnsent({ 1: 3 }, true), false);
  assert.equal(unsentAtClose(left, votedAmong({ '0xAB': { 1: 9 } }, '0xcd', false)), true);
  // Sent just before the close, or approved while it passed: the ballot is there.
  assert.equal(unsentAtClose(left, votedAmong({ '0xCD': { 1: 9 } }, '0xcd', false)), false);
  // Not read yet, or a secret vote: nothing is claimed.
  assert.equal(unsentAtClose(left, votedAmong(null, '0xcd', false)), false);
  assert.equal(unsentAtClose(left, votedAmong({ 'ballot-1': {} }, '0xcd', true)), false);
  assert.equal(unsentAtClose(false, false), false);
});
