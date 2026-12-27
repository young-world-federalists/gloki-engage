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
const START = { on: '2028-02-29', changes: [], n: 0 };
const T0 = new Date(2027, 8, 1, 12).getTime(); // 1 Sep 2027
const review = (on: string, day: number, over: object = {}): [string, string] =>
  [`review_${day}_x`, JSON.stringify({ v: 1, on, setAt: new Date(T0 + day * 86_400_000).toISOString(), by: ME, ...over })];
const reviewed = (...list: [string, string][]) => reviewOf(Object.fromEntries(list), CLOSED);
const steps = (r: ReturnType<typeof reviewOf>) => r?.changes.map((c) => [c.from, c.to]);

test('the review day: six months on, then the day set last, earlier or later, with every change', () => {
  assert.deepEqual(reviewOf({}, CLOSED), START);
  assert.deepEqual(reviewOf(null, null), null);
  assert.deepEqual(reviewOf({}, 'soon'), null);
  const back = reviewed(review('2028-05-01', 3), review('2028-01-15', 4, { by: OTHER }));
  assert.equal(back?.on, '2028-01-15');
  assert.deepEqual(back?.changes[0], { from: '2028-05-01', to: '2028-01-15', by: OTHER, setAt: new Date(T0 + 4 * 86_400_000).toISOString() });
  assert.deepEqual(steps(back), [['2028-05-01', '2028-01-15'], ['2028-02-29', '2028-05-01']]);
  // The same day again, or no day at all: no change.
  assert.deepEqual(steps(reviewed(review('2028-05-01', 3), review('2028-05-01', 5), review('2028-06-31', 6))), [['2028-02-29', '2028-05-01']]);
  // No closing recorded: the first day set starts it.
  assert.deepEqual(steps(reviewOf(Object.fromEntries([review('2028-05-01', 3)]), null)), [[null, '2028-05-01']]);
});

test('no entry can lock the review day: out of reach, a number that skips ahead, a clock that runs ahead', () => {
  assert.deepEqual(reviewed(review('2999-12-31', 3), review('2020-01-01', 4)), START);
  assert.deepEqual(reviewed(review('2028-05-01', 3, { n: Number.MAX_SAFE_INTEGER })), START);
  const ahead = [review('2029-05-01', 500, { n: 1 })];
  const current = reviewed(...ahead);
  assert.equal(current?.on, '2029-05-01');
  const made = newReviewDate('2028-04-01', current, '2027-09-10', OTHER, new Date(T0 + 9 * 86_400_000));
  assert.ok(made.ok);
  assert.equal(reviewed(...ahead, [made.key, made.value])?.on, '2028-04-01');
});

test('newReviewDate: from tomorrow to two years ahead, not the day it has; it reads back', () => {
  const now = new Date(T0);
  const made = newReviewDate('2027-09-02', START, '2027-09-01', ME, now);
  assert.ok(made.ok);
  assert.equal(made.key, `review_${T0}_abcdef01`);
  assert.deepEqual([reviewed([made.key, made.value])?.on, reviewed([made.key, made.value])?.n], ['2027-09-02', 1]);
  const last = newReviewDate('2029-09-01', START, '2027-09-01', ME, now);
  assert.ok(last.ok);
  assert.equal(reviewed([last.key, last.value])?.on, '2029-09-01');
  const why = (on: string) => newReviewDate(on, START, '2027-09-01', ME);
  assert.deepEqual(why(''), { ok: false, why: 'missing' });
  assert.deepEqual(why('2028-02-29'), { ok: false, why: 'same' });
  for (const on of ['2027-09-01', '2029-09-02', '2207-02-01']) assert.deepEqual(why(on), { ok: false, why: 'range' });
});

test('an aim whose number skips ahead is ignored, and one that follows the highest wins', () => {
  const entry = (aim: string, day: number, n: number, by = ME): [string, string] => [`aim_${day}_x`, JSON.stringify({ v: 1, aim, setAt: at(day).toISOString(), by, n })];
  const read = (...list: [string, string][]) => aimOf(Object.fromEntries(list));
  assert.equal(read(entry('Honest', 3, 1), entry('For ever', 4, Number.MAX_SAFE_INTEGER))?.now.aim, 'Honest');
  assert.equal(read(entry('Honest', 3, 1), entry('Skips', 4, 3))?.now.aim, 'Honest');
  assert.equal(read(entry('Honest', 3, 1), entry('Next', 4, 2), entry('After', 5, 3))?.now.aim, 'After');
  assert.equal(read(entry('Alone', 4, 7)), null);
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
