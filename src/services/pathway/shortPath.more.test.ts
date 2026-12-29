// The short pathway's steps, counts and dates (services/pathway/shortPath.ts).
//   npm run test:pathway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SHORT_STEPS, datesAhead, makeTimetable, datesDueFrom, datesStillLost, meetingTimetable, moveDate, openedTimetable, othersSeconding, parseTimetable,
  pathStage, shortSecondsNeeded, shortStepNumber, timetableValue, voteCloseFor, voteLengthMs, type Timetable,
} from './shortPath.ts';
import type { Step } from '../../types/pathway.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.parse('2027-01-04T09:00:00.000Z');
const iso = (at: number) => new Date(at).toISOString();
const ms = (time: string) => Date.parse(time);
const STAGES: Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
/** Agree by day 2, solutions until day 9, vote until day 12. */
const MEETINGS: Timetable = { v: 1, kind: 'meetings', agreeBy: iso(T0 + 2 * DAY), solutionsUntil: iso(T0 + 9 * DAY), voteUntil: iso(T0 + 12 * DAY) };

test('a short issue shows discussion as Solutions; a five-step issue keeps every stage', () => {
  assert.deepEqual(STAGES.map((s) => pathStage(s, true)), ['problem', 'proposals', 'proposals', 'vote', 'mandate']);
  assert.deepEqual(STAGES.map((s) => pathStage(s, false)), STAGES);
  assert.deepEqual(STAGES.map(shortStepNumber), [1, 2, 2, 3, null]);
  assert.deepEqual([...SHORT_STEPS], ['problem', 'proposals', 'vote']);
});

test('how many people besides the starter are needed', () => {
  const rows: [number, number][] = [[0, 0], [1, 0], [2, 1], [3, 2], [5, 2], [10, 2], [11, 3], [100, 20]];
  for (const [members, needed] of rows) assert.equal(shortSecondsNeeded(members), needed, `${members} members`);
});

test('who agreed: never the starter, never a person who is not a member, never "not for me"', () => {
  const members = ['0xAA', '0xBB', '0xCC', '0xDD'];
  assert.equal(othersSeconding({}, '0xAA', members), 0);
  assert.equal(othersSeconding({ '0xaa': 'up' }, '0xAA', members), 0);
  assert.equal(othersSeconding({ '0xAA': 'up', '0xbb': 'up', '0xCC': 'down', '0xDD': 'up' }, '0xaa', members), 2);
  // Someone who left the community, or never was in it.
  assert.equal(othersSeconding({ '0xBB': 'up', '0xEE': 'up' }, '0xAA', members), 1);
  assert.equal(othersSeconding({ '0xBB': 'up', '0xEE': 'up' }, '0xAA', null), 2);
  // One person written two ways is one person.
  assert.equal(othersSeconding({ '0xBB': 'up', '0xbb': 'up' }, '0xAA', null), 1);
});

test('dates around our meetings: all three, ahead, in order, a day to vote', () => {
  const d = { agreeBy: iso(T0 + HOUR), solutionsUntil: iso(T0 + DAY), voteUntil: iso(T0 + 2 * DAY) };
  const made = meetingTimetable(d, T0);
  assert.deepEqual(made, { ok: true, timetable: { v: 1, kind: 'meetings', ...d } });
  // What it makes is a timetable this app reads.
  assert.ok(made.ok && parseTimetable(timetableValue(made.timetable)));
  const why = (over: Partial<Record<keyof typeof d, string | null>>) => {
    const r = meetingTimetable({ ...d, ...over }, T0);
    return r.ok ? null : r.why;
  };
  assert.equal(why({ agreeBy: null }), 'missing');
  assert.equal(why({ solutionsUntil: '' }), 'missing');
  assert.equal(why({ voteUntil: 'soon' }), 'missing');
  assert.equal(why({ agreeBy: iso(T0) }), 'past');
  // Tonight is fine.
  assert.equal(why({ agreeBy: iso(T0 + 60_000) }), null);
  assert.equal(why({ solutionsUntil: d.agreeBy }), 'order');
  assert.equal(why({ voteUntil: iso(T0 + 2 * DAY - 1) }), 'shortVote');
  assert.equal(why({ voteUntil: d.agreeBy }), 'shortVote');
  // A time written with an offset is stored in one form.
  const offset = meetingTimetable({ ...d, voteUntil: '2027-01-06T12:00:00+03:00' }, T0);
  assert.ok(offset.ok && offset.timetable.voteUntil === iso(T0 + 2 * DAY));
});

test('solutions opened up to a day late change no date', () => {
  for (const kind of ['two', 'four'] as const) {
    const t = makeTimetable(kind, T0);
    for (const late of [-DAY, 0, 23 * HOUR, 24 * HOUR]) assert.equal(openedTimetable(t, ms(t.agreeBy) + late), t);
  }
});

test('solutions opened later than that keep their full time, and the vote its length', () => {
  const t = makeTimetable('two', T0);
  const now = ms(t.agreeBy) + 25 * HOUR + 60_000;
  const next = openedTimetable(t, now);
  assert.equal(next.agreeBy, t.agreeBy);
  // Seven days from now, up to the next whole hour.
  assert.equal(ms(next.solutionsUntil), ms(t.agreeBy) + 26 * HOUR + 7 * DAY);
  assert.equal(ms(next.solutionsUntil) % HOUR, 0);
  assert.equal(ms(next.voteUntil) - ms(next.solutionsUntil), 5 * DAY);
  // Asked again at the same time (a second try), nothing more moves.
  assert.equal(openedTimetable(next, now), next);
  // A later time the starter gave already is kept.
  const given = moveDate(t, 'solutionsUntil', iso(T0 + 60 * DAY))!;
  assert.equal(openedTimetable(given, now), given);
});

test('dates that were not moved after a late opening are found from the record', () => {
  const t = makeTimetable('two', T0);
  const opened = ms(t.agreeBy) + 3 * DAY;
  const later = opened + 2 * DAY;
  // Recorded, and the page closed before the dates: they move from the opening, not from now.
  assert.equal(datesDueFrom(t, iso(opened), later), opened);
  // Moved already, or given more time by an author since: nothing is due.
  const moved = openedTimetable(t, opened);
  assert.equal(datesDueFrom(moved, iso(opened), later), null);
  assert.equal(datesDueFrom(moveDate(moved, 'solutionsUntil', iso(later + 30 * DAY))!, iso(opened), later), null);
  // Opened on time, however late it is finished.
  assert.equal(datesDueFrom(t, t.agreeBy, later), null);
  // No record, or one that says no time: from now. One from the future counts as now.
  for (const none of [null, undefined, '', 'soon']) assert.equal(datesDueFrom(t, none, later), later);
  assert.equal(datesDueFrom(t, iso(later + 30 * DAY), later), later);
  assert.equal(datesDueFrom(MEETINGS, null, ms(MEETINGS.agreeBy) + 9 * DAY), null);
});

test('before the vote starts: dates lost after a late opening are put right only while solutions still gain days', () => {
  const t = makeTimetable('two', T0);
  const opened = ms(t.solutionsUntil) + DAY;
  assert.equal(datesStillLost(t, iso(opened), opened + HOUR), opened);
  // Saved already, nothing on record, opened on time, meetings: nothing to do.
  assert.equal(datesStillLost(openedTimetable(t, opened), iso(opened), opened + HOUR), null);
  for (const none of [null, undefined, '']) assert.equal(datesStillLost(t, none, opened + HOUR), null);
  assert.equal(datesStillLost(t, t.agreeBy, ms(t.solutionsUntil) + HOUR), null);
  assert.equal(datesStillLost(MEETINGS, iso(opened), opened + HOUR), null);
  // Solutions had their seven days since: the vote can start.
  assert.equal(datesStillLost(t, iso(opened), opened + 8 * DAY), null);
});

test('moving a date by whole days keeps the time of day of the dates after it, over a clock change', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'Europe/Berlin'; // The clock goes forward on 28 March 2027, back on 31 October.
  try {
    const local = (month: number, day: number, hour: number, minute = 0, second = 0) => new Date(2027, month - 1, day, hour, minute, second).toISOString();
    const meetings: Timetable = { v: 1, kind: 'meetings', agreeBy: local(3, 22, 19), solutionsUntil: local(4, 5, 19), voteUntil: local(4, 12, 19) };
    const moved = moveDate(meetings, 'agreeBy', local(3, 29, 19))!;
    assert.deepEqual([moved.agreeBy, moved.solutionsUntil, moved.voteUntil], [local(3, 29, 19), local(4, 12, 19), local(4, 19, 19)]);
    // The later date alone crosses the change.
    const vote = moveDate({ ...meetings, solutionsUntil: local(3, 23, 19), voteUntil: local(3, 27, 18) }, 'solutionsUntil', local(3, 25, 19))!;
    assert.equal(vote.voteUntil, local(3, 29, 18));
    const autumn = moveDate({ ...meetings, solutionsUntil: local(10, 29, 19), voteUntil: local(10, 30, 19) }, 'solutionsUntil', local(11, 2, 19))!;
    assert.equal(autumn.voteUntil, local(11, 3, 19));
    // The field has no seconds: a date with some still moves by whole days.
    const seconds = moveDate({ ...meetings, agreeBy: local(3, 22, 19, 0, 42) }, 'agreeBy', local(3, 29, 19))!;
    assert.equal(new Date(seconds.solutionsUntil).getHours(), 18);
    assert.ok(Math.abs(ms(seconds.solutionsUntil) - ms(local(4, 12, 19))) < 60_000);
    // Not whole days: by exactly as long.
    const hours = moveDate(meetings, 'agreeBy', local(3, 29, 21))!;
    assert.equal(ms(hours.solutionsUntil) - ms(meetings.solutionsUntil), ms(hours.agreeBy) - ms(meetings.agreeBy));
    // Still in order when a time of day does not exist on the new day (02:30 becomes 03:30).
    const gap = moveDate({ ...meetings, agreeBy: local(3, 20, 1), solutionsUntil: local(3, 21, 2, 30), voteUntil: local(3, 21, 3) }, 'agreeBy', local(3, 27, 1))!;
    assert.ok(parseTimetable(timetableValue(gap)));
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('dates around meetings never move by themselves', () => {
  for (const late of [23 * HOUR, 25 * HOUR, 30 * DAY]) assert.equal(openedTimetable(MEETINGS, ms(MEETINGS.agreeBy) + late), MEETINGS);
});

test('a vote closes as planned when it starts on time, and keeps its length when it starts late', () => {
  for (const t of [makeTimetable('two', T0), makeTimetable('four', T0), MEETINGS]) {
    const from = ms(t.solutionsUntil);
    for (const late of [0, HOUR / 2, HOUR]) assert.equal(voteCloseFor(t, from + late), t.voteUntil);
    assert.equal(ms(voteCloseFor(t, from + 2 * HOUR)), from + 2 * HOUR + voteLengthMs(t));
    assert.equal(ms(voteCloseFor(t, from + 2 * HOUR + 1)), from + 3 * HOUR + voteLengthMs(t));
  }
});

test('a vote never closes under 24 hours away', () => {
  const day: Timetable = { ...MEETINGS, voteUntil: iso(ms(MEETINGS.solutionsUntil) + DAY) };
  const from = ms(day.solutionsUntil);
  assert.equal(voteCloseFor(day, from), day.voteUntil);
  for (const late of [1, 30 * 60_000, HOUR, 2 * HOUR, 10 * DAY + 7]) {
    const close = ms(voteCloseFor(day, from + late));
    assert.ok(close - (from + late) >= DAY, `${late} ms late`);
    assert.equal(close % HOUR, 0);
  }
  // A stored timetable with no time to vote at all (another app's).
  const none: Timetable = { ...MEETINGS, voteUntil: MEETINGS.solutionsUntil };
  assert.ok(ms(voteCloseFor(none, ms(none.solutionsUntil))) - ms(none.solutionsUntil) >= DAY);
});

test('which dates are still ahead', () => {
  const t = MEETINGS;
  const [agree, solutions] = [ms(t.agreeBy), ms(t.solutionsUntil)];
  assert.equal(datesAhead(t, 'problem', agree - 1), 'all');
  assert.equal(datesAhead(t, 'problem', agree), 'vote');
  assert.equal(datesAhead(t, 'problem', solutions), null);
  for (const stage of ['discussion', 'proposals'] as const) {
    assert.equal(datesAhead(t, stage, agree - 1), 'vote');
    assert.equal(datesAhead(t, stage, solutions - 1), 'vote');
    assert.equal(datesAhead(t, stage, solutions), null);
  }
  assert.equal(datesAhead(t, 'vote', agree - 1), null);
  assert.equal(datesAhead(t, 'mandate', agree - 1), null);
});
