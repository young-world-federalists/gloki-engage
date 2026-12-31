// A comment whose answer got lost is looked for more than once (Composer.tsx).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lookAgain } from './lookAgain.ts';

/** Answers `true` from look number `from` on, and counts the looks. */
const appears = (from: number) => {
  const looks = { n: 0, look: async () => ++looks.n >= from };
  return looks;
};

test('what shows a moment later is found, and the looking stops there', async () => {
  const late = appears(3);
  assert.equal(await lookAgain(late.look, [0, 1, 1, 1]), true);
  assert.equal(late.n, 3);
  const atOnce = appears(1);
  assert.equal(await lookAgain(atOnce.look, [0, 1, 1, 1]), true);
  assert.equal(atOnce.n, 1);
});

test('what never shows is looked for a few times, then given up', async () => {
  const never = appears(Infinity);
  assert.equal(await lookAgain(never.look, [0, 1, 1]), false);
  assert.equal(never.n, 3);
});
