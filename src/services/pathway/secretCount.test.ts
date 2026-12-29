import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ballotMissed, countState, keptCount, secretCountOf } from './secretCount.ts';

const out = { credits_per_voter: 100, count: 'out', roll: 12, cast: 10, counted: 3, spoiled: 1, results: { 1: 4, 2: 1 } };

test('a ballot that could not be read is "unread", never an empty vote', () => {
  assert.equal(countState(secretCountOf({ credits_per_voter: 0, status: 'closed', count: 'unread' }, true)), 'unread');
  // The configuration itself did not arrive, or an answer says nothing of the count.
  assert.equal(countState(secretCountOf(null, true)), 'unread');
  assert.equal(countState(secretCountOf({ credits_per_voter: 100 }, true)), 'unread');
  assert.equal(countState(secretCountOf({ count: 'unusable' }, true)), 'unusable');
  // The issue's link is gone, and this device remembers it: still no open vote.
  assert.equal(countState(secretCountOf({ count: 'unusable' }, false)), 'unusable');
});

test('an open vote has no standing, whatever arrived', () => {
  assert.equal(secretCountOf({ credits_per_voter: 100, status: 'closed' }, false), null);
  assert.equal(secretCountOf(null, false), null);
  assert.equal(countState(null), null);
});

test('counting, never counted and out are three things', () => {
  assert.equal(countState(secretCountOf({ ...out, count: 'counting' }, true)), 'counting');
  assert.equal(countState(secretCountOf({ ...out, count: 'failed' }, true)), 'uncounted');
  const read = secretCountOf(out, true);
  assert.equal(countState(read), null);
  assert.deepEqual([read?.roll, read?.cast, read?.counted, read?.spoiled, read?.results, read?.missed], [12, 10, 3, 1, { 1: 4, 2: 1 }, false]);
  assert.equal(secretCountOf({ ...out, missed: true }, true)?.missed, true);
});

test('a later read that fails keeps the result already on screen', () => {
  const good = secretCountOf(out, true);
  const failed = secretCountOf(null, true);
  assert.equal(keptCount(good, failed), good);
  assert.equal(keptCount(null, failed), failed);
  assert.equal(keptCount(failed, good), good);
  assert.equal(keptCount(good, null), null);
});

test('a voter whose ballot never arrived is told once the vote is over, and nobody else is', () => {
  const lost = { recorded: false, used: false };
  assert.equal(ballotMissed(lost, 1000, 1060), true);
  assert.equal(ballotMissed(lost, 1000, 1030), false);
  assert.equal(ballotMissed({ ...lost, recorded: true }, 1000, 5000), false);
  assert.equal(ballotMissed({ ...lost, used: true }, 1000, 5000), false);
  assert.equal(ballotMissed(null, 1000, 5000), false);
});
