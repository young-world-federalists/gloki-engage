// What a write of the `timetable` property does: write, keep or refuse. The
// calls themselves are in services/contracts/timetable.ts.
//   npm run test:pathway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addChoice, makeTimetable, moveChoice, moveDate, timetableValue } from './shortPath.ts';

const DAY = 86_400_000;
const T0 = Date.parse('2027-01-04T09:00:00.000Z');
const NEW = makeTimetable('two', T0);
const THERE = makeTimetable('four', T0);
const STORED = timetableValue(THERE);
const UNREADABLE = ['{"v":2,"kind":"two"}', 'nonsense', '{}', 7];

test('a new issue gets its timetable once', () => {
  for (const none of [undefined, null, '']) assert.deepEqual(addChoice('problem', none, NEW), { do: 'write', timetable: NEW });
});

test('a timetable that is there already is kept, at any step', () => {
  for (const stage of ['problem', 'discussion', 'proposals', 'vote', 'mandate', null] as const) {
    assert.deepEqual(addChoice(stage, STORED, NEW), { do: 'keep', timetable: THERE });
  }
});

test('no timetable is added after Problem, or when the step is not known', () => {
  for (const stage of ['discussion', 'proposals', 'vote', 'mandate', null] as const) {
    assert.deepEqual(addChoice(stage, undefined, NEW), { do: 'refuse', why: 'leftProblem' });
  }
});

test('a value this app cannot read is never overwritten', () => {
  for (const raw of UNREADABLE) {
    assert.deepEqual(addChoice('problem', raw, NEW), { do: 'refuse', why: 'none' });
    assert.deepEqual(moveChoice('problem', raw, 'agreeBy', NEW.voteUntil), { do: 'refuse', why: 'none' });
  }
});

test('a date moves later, and the later ones with it', () => {
  const to = new Date(Date.parse(THERE.agreeBy) + DAY).toISOString();
  assert.deepEqual(moveChoice('problem', STORED, 'agreeBy', to), { do: 'write', timetable: moveDate(THERE, 'agreeBy', to) });
  const until = new Date(Date.parse(THERE.solutionsUntil) + DAY).toISOString();
  for (const stage of ['problem', 'discussion', 'proposals'] as const) {
    assert.deepEqual(moveChoice(stage, STORED, 'solutionsUntil', until), { do: 'write', timetable: moveDate(THERE, 'solutionsUntil', until) });
  }
});

test('never earlier; the same time writes nothing', () => {
  const earlier = new Date(Date.parse(THERE.agreeBy) - 1).toISOString();
  assert.deepEqual(moveChoice('problem', STORED, 'agreeBy', earlier), { do: 'refuse', why: 'earlier' });
  assert.deepEqual(moveChoice('problem', STORED, 'agreeBy', 'soon'), { do: 'refuse', why: 'earlier' });
  assert.deepEqual(moveChoice('problem', STORED, 'agreeBy', THERE.agreeBy), { do: 'keep', timetable: THERE });
});

test('a date whose step is over is closed; no timetable is ever added by a move', () => {
  const late = '2028-01-01T00:00:00.000Z';
  for (const stage of ['discussion', 'proposals', 'vote', 'mandate', null] as const) {
    assert.deepEqual(moveChoice(stage, STORED, 'agreeBy', late), { do: 'refuse', why: 'closed' });
  }
  for (const stage of ['vote', 'mandate', null] as const) {
    assert.deepEqual(moveChoice(stage, STORED, 'solutionsUntil', late), { do: 'refuse', why: 'closed' });
  }
  assert.deepEqual(moveChoice('problem', undefined, 'agreeBy', late), { do: 'refuse', why: 'none' });
});
