import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mayAskAgain } from './askAgain.ts';

test('a request may be sent again once it has waited an hour', () => {
  const now = 1_800_000_000_000;
  assert.equal(mayAskAgain(now - 59 * 60_000, now), false);
  assert.equal(mayAskAgain(now - 61 * 60_000, now), true);
  assert.equal(mayAskAgain(0, now), false, 'an unknown time');
});
