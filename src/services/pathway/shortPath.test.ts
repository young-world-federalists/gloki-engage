import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isShortIssue, makeTimetable, moveDate, parseTimetable, shortSecondsNeeded, shortStepOf,
  timetableOf, timetableValue, voteLengthMs, waitsForMovers, TIMETABLE_PROPERTY,
} from './shortPath.ts';
import { countMetrics, otherCauseId, plainSigns, solutionAnswer, solutionCount } from './solutionFields.ts';

const DAY = 86_400_000;
const T0 = Date.parse('2027-01-04T09:00:00Z');

test('an issue without a timetable keeps five steps', () => {
  assert.equal(isShortIssue({}), false);
  assert.equal(isShortIssue(null), false);
  assert.equal(isShortIssue({ [TIMETABLE_PROPERTY]: 'nonsense' }), false);
  assert.equal(isShortIssue({ [TIMETABLE_PROPERTY]: JSON.stringify({ v: 2, kind: 'two' }) }), false);
});

test('a timetable round-trips and marks the issue short', () => {
  const t = makeTimetable('two', T0);
  assert.equal(Date.parse(t.agreeBy) - T0, 3 * DAY);
  assert.equal(Date.parse(t.solutionsUntil) - T0, 10 * DAY);
  assert.equal(Date.parse(t.voteUntil) - T0, 15 * DAY);
  const props = { [TIMETABLE_PROPERTY]: timetableValue(t) };
  assert.deepEqual(timetableOf(props), t);
  assert.equal(isShortIssue(props), true);
  assert.equal(voteLengthMs(t), 5 * DAY);
  assert.equal(voteLengthMs(makeTimetable('four', T0)), 7 * DAY);
});

test('dates out of order are not a timetable', () => {
  const t = makeTimetable('two', T0);
  assert.equal(parseTimetable(JSON.stringify({ ...t, solutionsUntil: t.voteUntil, voteUntil: t.agreeBy })), null);
});

test('a date moves later only, and pushes the later ones along', () => {
  const t = makeTimetable('two', T0);
  assert.equal(moveDate(t, 'agreeBy', new Date(T0 + 2 * DAY).toISOString()), null);
  const m = moveDate(t, 'agreeBy', new Date(T0 + 5 * DAY).toISOString());
  assert.ok(m);
  assert.equal(Date.parse(m.solutionsUntil) - T0, 12 * DAY);
  assert.equal(Date.parse(m.voteUntil) - T0, 17 * DAY);
  const v = moveDate(t, 'voteUntil', new Date(T0 + 20 * DAY).toISOString());
  assert.ok(v);
  assert.equal(v.agreeBy, t.agreeBy);
});

test('steps of a short issue', () => {
  assert.equal(shortStepOf('problem'), 'problem');
  assert.equal(shortStepOf('discussion'), 'solutions');
  assert.equal(shortStepOf('proposals'), 'solutions');
  assert.equal(shortStepOf('vote'), 'vote');
  assert.equal(shortStepOf('mandate'), 'result');
});

test('one in five members, at least two, never more than everyone else', () => {
  assert.equal(shortSecondsNeeded(0), 0);
  assert.equal(shortSecondsNeeded(1), 0);
  assert.equal(shortSecondsNeeded(2), 1);
  assert.equal(shortSecondsNeeded(3), 2);
  assert.equal(shortSecondsNeeded(5), 2);
  assert.equal(shortSecondsNeeded(10), 2);
  assert.equal(shortSecondsNeeded(20), 4);
  assert.equal(shortSecondsNeeded(35), 7);
  assert.equal(shortSecondsNeeded(100), 20);
});

test('what a solution answers', () => {
  assert.deepEqual(solutionAnswer(''), { kind: 'none' });
  assert.deepEqual(solutionAnswer(undefined), { kind: 'none' });
  assert.deepEqual(solutionAnswer('12'), { kind: 'cause', causeId: '12' });
  assert.deepEqual(solutionAnswer(otherCauseId('  Faster than waiting ')), { kind: 'other', reason: 'Faster than waiting' });
  assert.deepEqual(solutionAnswer('other:   '), { kind: 'none' });
});

test('what a solution counts, old and new', () => {
  assert.deepEqual(solutionCount(countMetrics('Schools with safe water', '3 of 14')), { count: 'Schools with safe water', now: '3 of 14', more: [] });
  assert.deepEqual(solutionCount(['Fewer lorries', 'Cleaner air']), { count: 'Fewer lorries', now: '', more: ['Cleaner air'] });
  assert.deepEqual(solutionCount(undefined), { count: '', now: '', more: [] });
  assert.deepEqual(plainSigns(['A', 'now: 3', 'B']), ['A', 'B']);
});

test('when a short issue may be waiting for the people who move it on', () => {
  const t = makeTimetable('two', T0);
  assert.equal(waitsForMovers(t, 'problem', T0), true);
  // Half open: only its movers can finish it.
  assert.equal(waitsForMovers(t, 'discussion', T0), true);
  assert.equal(waitsForMovers(t, 'proposals', Date.parse(t.solutionsUntil) - 1), false);
  assert.equal(waitsForMovers(t, 'proposals', Date.parse(t.solutionsUntil)), true);
  assert.equal(waitsForMovers(t, 'vote', Date.parse(t.voteUntil) - 1), false);
  assert.equal(waitsForMovers(t, 'vote', Date.parse(t.voteUntil)), true);
  assert.equal(waitsForMovers(t, 'mandate', T0 + 100 * DAY), false);
});
