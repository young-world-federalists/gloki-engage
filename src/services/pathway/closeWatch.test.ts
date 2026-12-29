import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLOSE_MARGIN_MS, CLOSE_RETRY_MS, LONGEST_WAIT_MS, closeIsDue, closeWait } from './closeWatch.ts';

const CLOSE = '2027-01-10T18:00:00.000Z';
const at = Date.parse(CLOSE);

test('the read comes just after the close, not before', () => {
  assert.equal(closeWait([CLOSE], at - 10_000, false), 10_000 + CLOSE_MARGIN_MS);
  assert.equal(closeIsDue(CLOSE, at), false);
  assert.equal(closeIsDue(CLOSE, at + CLOSE_MARGIN_MS), true);
});

test('a read at the close that failed is tried again, and a page opened late asks at once', () => {
  assert.equal(closeWait([CLOSE], at + 5000, false), 0);
  assert.equal(closeWait([CLOSE], at + 5000, true), CLOSE_RETRY_MS);
  assert.equal(closeWait([CLOSE], at + 7 * 86_400_000, true), CLOSE_RETRY_MS);
});

test('a close further away than one timer can wait is waited for in parts', () => {
  assert.equal(closeWait([CLOSE], at - 60 * 86_400_000, false), LONGEST_WAIT_MS);
});

test('of several votes, the next close decides, also while an earlier one is being tried again', () => {
  const later = new Date(at + 20_000).toISOString();
  assert.equal(closeWait([later, CLOSE], at - 1000, false), 1000 + CLOSE_MARGIN_MS);
  assert.equal(closeWait([later, CLOSE], at + 5000, true), 15_000 + CLOSE_MARGIN_MS);
});

test('no close, or one that cannot be read, waits for nothing', () => {
  assert.equal(closeWait([], at, false), null);
  assert.equal(closeWait(['soon'], at, false), null);
  assert.equal(closeIsDue('soon', at), false);
});
