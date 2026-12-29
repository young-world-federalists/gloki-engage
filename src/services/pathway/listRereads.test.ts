// When a list reads a new issue's step again without an event.
//   node --test src/services/pathway/listRereads.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEW_ISSUE_GAPS_MS, nextReread, noteReread, type ListedStep, type Tries } from './listRereads.ts';

const NOW = Date.parse('2027-01-10T09:00:00Z');
const OLD = NOW - 5 * 24 * 60 * 60_000;

/** Every time the issue is asked for from `from` on, when each read leaves it as it is. */
function asks(issue: ListedStep, from: number, tries: Tries = new Map()): number[] {
  const out: number[] = [];
  let now = from;
  for (let next = nextReread(issue, tries, now); next !== null && out.length < 20; next = nextReread(issue, tries, now)) {
    now = Math.max(now, next);
    noteReread(tries, issue.id, now);
    out.push(now);
  }
  return out;
}

test('a new issue without dates is read again three times, then left', () => {
  const [a, b, c] = NEW_ISSUE_GAPS_MS;
  const times = [NOW + a, NOW + a + b, NOW + a + b + c];
  const made: ListedStep = { id: 'n', createdAt: NOW - 3000, stage: 'problem', short: false };
  assert.deepEqual(asks(made, NOW), times);
  assert.deepEqual(asks({ ...made, stage: '_unknown', short: undefined }, NOW), times);
  // Two screens that share `tries` ask once between them.
  const tries: Tries = new Map();
  asks(made, NOW, tries);
  assert.deepEqual(asks(made, NOW + 60_000, tries), []);
});

test('nothing for an issue with its dates, a round, an older issue, or one not read yet', () => {
  const made: ListedStep = { id: 'n', createdAt: NOW, stage: 'problem', short: false };
  assert.deepEqual(asks({ ...made, short: true }, NOW), []);
  assert.deepEqual(asks({ ...made, round: true }, NOW), []);
  assert.deepEqual(asks({ ...made, createdAt: OLD }, NOW), []);
  assert.deepEqual(asks({ ...made, createdAt: 0 }, NOW), []);
  assert.deepEqual(asks({ ...made, createdAt: undefined }, NOW), []);
  assert.deepEqual(asks({ ...made, stage: undefined, short: undefined }, NOW), []);
  // A vote's close is closeWatch.ts's to watch.
  assert.deepEqual(asks({ ...made, stage: 'vote' }, NOW), []);
});
