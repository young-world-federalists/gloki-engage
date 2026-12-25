import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stewardShouldLook } from './stewardWatch.ts';

const HOUR = 3_600_000;
const now = 1_800_000_000_000;
const held = (hours: number) => ({ steward: 'steward', candidate: 'someone', candidateSince: now - hours * HOUR });

test('the steward looks once the place has been held for more than a day', () => {
  assert.equal(stewardShouldLook(held(23), 'steward', now), false);
  assert.equal(stewardShouldLook(held(24), 'steward', now), false);
  assert.equal(stewardShouldLook(held(25), 'steward', now), true);
});

test('nobody else is told', () => {
  assert.equal(stewardShouldLook(held(48), 'another verified person', now), false);
  assert.equal(stewardShouldLook({ ...held(48), steward: '' }, '', now), false);
});

test('a free place, an unknown time or nothing read yet shows no dot', () => {
  assert.equal(stewardShouldLook({ ...held(48), candidate: '' }, 'steward', now), false);
  assert.equal(stewardShouldLook({ ...held(48), candidateSince: 0 }, 'steward', now), false);
  assert.equal(stewardShouldLook(null, 'steward', now), false);
});
