// When a list reads an issue's step again without an event.
//   node --test src/services/pathway/listRereads.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AFTER_CLOSE_MS, CLOSE_RETRY_MS, NEW_ISSUE_GAPS_MS, nextReread, noteReread, type ListedStep, type Tries } from './listRereads.ts';

const NOW = Date.parse('2027-01-10T09:00:00Z');
const DUE = '2027-01-10T10:00:00.000Z';
const OLD = NOW - 5 * 24 * 60 * 60_000;

/** Every time the issue is asked for from `from` on, when each read leaves it as it is. */
function asks(issue: ListedStep, from: number, tries: Tries = new Map()): number[] {
  const out: number[] = [];
  let now = from;
  for (let next = nextReread(issue, tries, now); next && out.length < 20; next = nextReread(issue, tries, now)) {
    now = Math.max(now, next.at);
    noteReread(tries, next.key, now);
    out.push(now);
  }
  return out;
}

test('a vote with a kept closing time is read again just after it, and thrice at most', () => {
  const vote: ListedStep = { id: 'a', createdAt: OLD, stage: 'vote', short: true, resultDue: DUE };
  const first = Date.parse(DUE) + AFTER_CLOSE_MS;
  assert.deepEqual(asks(vote, NOW), [first, first + CLOSE_RETRY_MS, first + 2 * CLOSE_RETRY_MS]);
  // Back in the list, or a phone woken, long after the close: at once.
  const late = Date.parse(DUE) + 60 * 60_000;
  assert.equal(asks(vote, late)[0], late);
  assert.equal(nextReread({ ...vote, stage: 'mandate', resultDue: null }, new Map(), late), null);
});

test('a close moved later is a time of its own', () => {
  const tries: Tries = new Map();
  const vote: ListedStep = { id: 'a', createdAt: OLD, stage: 'vote', short: true, resultDue: DUE };
  asks(vote, NOW, tries);
  const later = '2027-01-11T10:00:00.000Z';
  assert.equal(nextReread({ ...vote, resultDue: later }, tries, NOW)?.at, Date.parse(later) + AFTER_CLOSE_MS);
});

test('a vote that ends by hand is not asked for; one whose dates are not held, once', () => {
  assert.deepEqual(asks({ id: 'a', createdAt: OLD, stage: 'vote', short: false, resultDue: null }, NOW), []);
  assert.deepEqual(asks({ id: 'a', createdAt: OLD, stage: 'vote', short: true }, NOW), [NOW]);
});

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
});
