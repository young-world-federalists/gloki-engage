// The timetable the create page's fields stand for.
//   node --test src/components/initiative/timetableForm.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_TIMETABLE, refusedDate, timetableFrom, type TimetableFormValue } from './timetableForm.ts';
import { makeTimetable } from '../../services/pathway/shortPath.ts';

const NOW = new Date(2027, 0, 4, 12, 0).getTime();
const meetings = (agreeBy: string, solutionsUntil: string, voteUntil: string): TimetableFormValue =>
  ({ kind: 'meetings', agreeBy, solutionsUntil, voteUntil });
const why = (value: TimetableFormValue) => {
  const made = timetableFrom(value, NOW);
  return made.ok ? null : [made.why, refusedDate(value, made.why)];
};

test('the two fixed lengths count from the moment given, whatever the date fields hold', () => {
  assert.deepEqual(timetableFrom(EMPTY_TIMETABLE, NOW), { ok: true, timetable: makeTimetable('two', NOW) });
  assert.deepEqual(timetableFrom({ ...EMPTY_TIMETABLE, kind: 'four', agreeBy: 'x' }, NOW), { ok: true, timetable: makeTimetable('four', NOW) });
});

test('around our meetings: the dates as picked on this device, tonight included', () => {
  const made = timetableFrom(meetings('2027-01-04T19:00', '2027-01-11T19:00', '2027-01-18T19:00'), NOW);
  assert.ok(made.ok);
  assert.equal(made.timetable.agreeBy, new Date(2027, 0, 4, 19, 0).toISOString());
  assert.equal(made.timetable.kind, 'meetings');
});

test('a refusal names the date it is about', () => {
  assert.deepEqual(why(meetings('', '', '')), ['missing', 'agreeBy']);
  assert.deepEqual(why(meetings('2027-01-05T19:00', '', '2027-01-18T19:00')), ['missing', 'solutionsUntil']);
  assert.deepEqual(why(meetings('2027-01-04T11:00', '2027-01-11T19:00', '2027-01-18T19:00')), ['past', 'agreeBy']);
  assert.deepEqual(why(meetings('2027-01-12T19:00', '2027-01-11T19:00', '2027-01-18T19:00')), ['order', 'solutionsUntil']);
  assert.deepEqual(why(meetings('2027-01-05T19:00', '2027-01-11T19:00', '2027-01-12T18:00')), ['shortVote', 'voteUntil']);
  assert.equal(why(meetings('2027-01-05T19:00', '2027-01-11T19:00', '2027-01-12T19:00')), null);
});

test('a vote that would close months away is asked about, for the date it was asked about', () => {
  const slip = meetings('2027-01-05T19:00', '2027-01-11T19:00', '2028-01-18T19:00');
  assert.deepEqual(why(slip), ['far', 'voteUntil']);
  assert.equal(why({ ...slip, farFor: slip.voteUntil }), null);
  assert.deepEqual(why({ ...slip, voteUntil: '2029-01-18T19:00', farFor: slip.voteUntil }), ['far', 'voteUntil']);
});
