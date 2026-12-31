// The step line of a card: three steps for a short issue, five for the others.
//   node --test src/components/initiative/IssueCard.short.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, cardSteps, stepNumber } from './IssueCard.facts.ts';

const on = (bars: boolean[]) => bars.filter(Boolean).length;

test('five steps: the number and the bars of before', () => {
  for (const stage of STEPS) {
    const { number, bars } = cardSteps(stage, false);
    assert.equal(number, stepNumber(stage));
    assert.equal(bars.length, 5);
    assert.deepEqual(bars, STEPS.map((s) => stepNumber(s) <= stepNumber(stage)));
  }
});

test('a short issue: three steps, its half-opened stage at Solutions, no number at the result', () => {
  const read = STEPS.map((stage) => {
    const { number, bars } = cardSteps(stage, true);
    return [stage, number, on(bars), bars.length];
  });
  assert.deepEqual(read, [
    ['problem', 1, 1, 3],
    ['discussion', 2, 2, 3],
    ['proposals', 2, 2, 3],
    ['vote', 3, 3, 3],
    ['mandate', null, 3, 3],
  ]);
});

test('not known how many steps: neither a number nor bars', () => {
  for (const stage of STEPS) assert.deepEqual(cardSteps(stage, null), { number: null, bars: [] });
});
