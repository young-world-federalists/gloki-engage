// The aim and the review day of a result (npm run test:pathway).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AIM_MAX, aimOf, newAim, newReviewDate, reviewOf, voteClosedAt } from './resultDates.ts';

const ME = '0xAbCdEf0123456789abcdef0123456789ABCDEF01';
const OTHER = '0x2222222222222222222222222222222222222222';
const at = (day: number) => new Date(Date.UTC(2027, 1, day, 12));
const aims = (...list: [string, number, string?][]): Record<string, string> =>
  Object.fromEntries(list.map(([text, day, by]) => {
    const made = newAim(text, by ?? ME, null, at(day));
    assert.ok(made.ok);
    return [made.key, made.value];
  }));

test('the aim: none, one, and what it was before', () => {
  assert.equal(aimOf(null), null);
  assert.equal(aimOf({ vote_plan: '{"v":1}' }), null);
  const first = aims([' 10 of 14 schools ', 3]);
  assert.deepEqual(Object.keys(first), [`aim_${at(3).getTime()}_abcdef01`]);
  const was = { aim: '10 of 14 schools', setAt: at(3).toISOString(), by: ME, n: 1 };
  assert.deepEqual(aimOf(first), { now: was, was: null });
  // The latest wins, whatever order the properties come in.
  const now = { aim: '12 of 14 schools', setAt: at(5).toISOString(), by: OTHER, n: 1 };
  assert.deepEqual(aimOf({ ...aims(['12 of 14 schools', 5, OTHER]), ...first }), { now, was });
  // Saved again with the same words: "was" is still the other aim.
  assert.equal(aimOf({ ...aims(['12 of 14 schools', 5], ['12 of 14 schools', 6]), ...first })?.was?.aim, '10 of 14 schools');
  assert.equal(aimOf(aims(['Same', 5], ['Same', 6]))?.was, null);
});

test('two authors at the same moment do not overwrite each other', () => {
  assert.equal(Object.keys(aims(['A', 3], ['B', 3, OTHER])).length, 2);
});

test('an aim this app did not write is ignored; a long one is cut; empty and long ones are refused', () => {
  const good = { v: 1, aim: 'x', setAt: at(3).toISOString(), by: ME };
  for (const value of ['', '{', 'null', '[]', ...[{ v: 2 }, { aim: '  ' }, { aim: 4 }, { setAt: 'soon' }, { setAt: '2027-02-03' }, { by: '' }, { by: 7 }].map((o) => JSON.stringify({ ...good, ...o }))]) {
    assert.equal(aimOf({ aim_1_x: value }), null, value);
  }
  assert.equal(aimOf({ aim_1_x: JSON.stringify({ ...good, aim: '🌍'.repeat(200) }) })?.now.aim, '🌍'.repeat(AIM_MAX));
  assert.deepEqual(newAim('  ', ME, null), { ok: false, why: 'empty' });
  assert.deepEqual(newAim('a'.repeat(AIM_MAX + 1), ME, null), { ok: false, why: 'long' });
  assert.equal(newAim('🌍'.repeat(AIM_MAX), ME, null).ok, true);
});

test('the vote closed at the earlier of the two times that are known', () => {
  const [a, b] = [at(3).toISOString(), at(5).toISOString()];
  assert.equal(voteClosedAt(b, a), a);
  assert.equal(voteClosedAt(a, b), a);
  assert.equal(voteClosedAt(null, b), b);
  assert.equal(voteClosedAt(a, 'soon'), a);
  assert.equal(voteClosedAt(null, null), null);
});

const CLOSED = new Date(2027, 7, 31, 18).toISOString();
const START = { on: '2028-02-29', was: null, setBy: null, setAt: null };
const review = (on: string, day: number): [string, string] => [`review_${day}_x`, JSON.stringify({ v: 1, on, setAt: at(day).toISOString(), by: ME })];

test('the review day: six months on, then later days only', () => {
  assert.deepEqual(reviewOf({}, CLOSED), START);
  assert.deepEqual(reviewOf(null, null), null);
  assert.deepEqual(reviewOf({}, 'soon'), null);
  const moved = { on: '2028-05-01', was: '2028-02-29', setBy: ME, setAt: at(3).toISOString() };
  assert.deepEqual(reviewOf(Object.fromEntries([review('2028-05-01', 3)]), CLOSED), moved);
  // Earlier, the same, or no day at all: ignored.
  assert.deepEqual(reviewOf(Object.fromEntries([review('2028-05-01', 3), review('2028-04-30', 4), review('2028-05-01', 5), review('2028-06-31', 6)]), CLOSED), moved);
  assert.deepEqual(reviewOf(Object.fromEntries([review('2028-01-01', 3)]), CLOSED), START);
  // No closing recorded: the first day set starts it.
  assert.deepEqual(reviewOf(Object.fromEntries([review('2028-05-01', 3)]), null), { ...moved, was: null });
});

test('newReviewDate: a day, after today, later than the one it has; it reads back', () => {
  const made = newReviewDate('2028-05-01', START, '2027-09-01', ME, at(3));
  assert.ok(made.ok);
  assert.equal(made.key, `review_${at(3).getTime()}_abcdef01`);
  assert.equal(reviewOf({ [made.key]: made.value }, CLOSED)?.on, '2028-05-01');
  assert.deepEqual(newReviewDate('', START, '2027-09-01', ME), { ok: false, why: 'missing' });
  assert.deepEqual(newReviewDate('2028-02-29', START, '2027-09-01', ME), { ok: false, why: 'notLater' });
  assert.deepEqual(newReviewDate('2028-05-01', START, '2028-05-01', ME), { ok: false, why: 'notLater' });
  assert.equal(newReviewDate('2027-09-02', null, '2027-09-01', ME).ok, true);
});

test('an aim set after one from a device whose clock runs ahead still counts', () => {
  const ahead = aims(['From a fast clock', 25]);
  const made = newAim('Set later', OTHER, aimOf(ahead)?.now ?? null, at(5));
  assert.ok(made.ok);
  const read = aimOf({ ...ahead, [made.key]: made.value });
  assert.equal(read?.now.aim, 'Set later');
  assert.equal(read?.now.setAt, at(5).toISOString());
  assert.equal(read?.was?.aim, 'From a fast clock');
});
