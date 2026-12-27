// What the "How long should it take?" fields hold, and the timetable they stand
// for (docs/SHORT_PATHWAY.md). The dates are the texts of date fields, in this
// device's time. The rules are services/pathway/shortPath.ts's. Pure apart from
// the device's time zone.
//   node --test src/components/initiative/timetableForm.council.test.ts
import {
  makeTimetable,
  meetingTimetable,
  type MeetingRefusal,
  type Timetable,
  type TimetableKind,
} from '../../services/pathway/shortPath.ts';
import { pickedMoment } from './nowNext/dates.ts';

export type TimetableDate = 'agreeBy' | 'solutionsUntil' | 'voteUntil';
export const TIMETABLE_DATES: readonly TimetableDate[] = ['agreeBy', 'solutionsUntil', 'voteUntil'];

export type TimetableFormValue = { kind: TimetableKind } & Record<TimetableDate, string>;

export const EMPTY_TIMETABLE: TimetableFormValue = { kind: 'two', agreeBy: '', solutionsUntil: '', voteUntil: '' };

const moment = (text: string): string | null => pickedMoment({ kind: 'pick', text }, [], true) ?? null;

/** The timetable of an issue started at `now` (ms), or why the picked dates cannot be one. */
export function timetableFrom(
  value: TimetableFormValue,
  now: number,
): { ok: true; timetable: Timetable } | { ok: false; why: MeetingRefusal } {
  if (value.kind !== 'meetings') return { ok: true, timetable: makeTimetable(value.kind, now) };
  return meetingTimetable(
    { agreeBy: moment(value.agreeBy), solutionsUntil: moment(value.solutionsUntil), voteUntil: moment(value.voteUntil) },
    now,
  );
}

/** The date a refusal is about: the one named, marked and given the focus. */
export function refusedDate(value: TimetableFormValue, why: MeetingRefusal): TimetableDate {
  if (why === 'past') return 'agreeBy';
  if (why === 'order') return 'solutionsUntil';
  if (why === 'shortVote') return 'voteUntil';
  return TIMETABLE_DATES.find((d) => moment(value[d]) === null) ?? 'agreeBy';
}
