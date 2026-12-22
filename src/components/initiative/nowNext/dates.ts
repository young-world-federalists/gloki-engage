// Dates for the box's sheets: chips' moments, and what a date field holds, in
// this device's time. Pure apart from the device's time zone.
import type { TFunction } from '../../../i18n';
import type { Step } from '../../../types/pathway';

export type DatePick = { kind: 'chip'; id: string } | { kind: 'pick'; text: string } | { kind: 'none' };

export interface DateChip {
  id: string;
  label: string;
  /** The moment it stands for (ISO). */
  iso: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n: number): string => String(n).padStart(2, '0');

/** `now` plus `days`, moved up to the next whole hour (a closing time). */
export function inDaysAtHour(now: number, days: number): string {
  const d = new Date(now + days * DAY_MS);
  if (d.getMinutes() || d.getSeconds() || d.getMilliseconds()) {
    d.setHours(d.getHours() + 1, 0, 0, 0);
  }
  return d.toISOString();
}

/** The end of the local day `days` from now (a planned date: the day counts, not the hour). */
export function endOfDayIn(now: number, days: number): string {
  const d = new Date(now + days * DAY_MS);
  d.setHours(23, 59, 0, 0);
  return d.toISOString();
}

/** A moment as a date field writes it, in this device's time: "2027-01-09" or "2027-01-09T18:00". */
export function localText(iso: string, withTime: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime ? `${day}T${pad(d.getHours())}:${pad(d.getMinutes())}` : day;
}

/** What a date field holds, as a moment in this device's time; a day alone is its end. Null when unreadable. */
export function fromLocalText(text: string, withTime: boolean): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const date = withTime && m[4] !== undefined ? new Date(y, mo, d, Number(m[4]), Number(m[5])) : new Date(y, mo, d, 23, 59);
  if (Number.isNaN(date.getTime()) || date.getMonth() !== mo) return null;
  return date.toISOString();
}

/** The moment chosen: an ISO time, null for "No date", undefined while a picked date is missing or unreadable. */
export function pickedMoment(pick: DatePick, chips: readonly DateChip[], withTime: boolean): string | null | undefined {
  if (pick.kind === 'none') return null;
  if (pick.kind === 'chip') return chips.find((c) => c.id === pick.id)?.iso;
  return fromLocalText(pick.text, withTime) ?? undefined;
}

/** The chips of a planned date, from `now`; Causes start at 5 days, Solutions at a week. */
export function planChips(now: number, t: TFunction): DateChip[] {
  return [
    { id: '3', label: t('pathway.nowNext.inDays3', 'In 3 days'), iso: endOfDayIn(now, 3) },
    { id: '5', label: t('pathway.nowNext.inDays5', 'In 5 days'), iso: endOfDayIn(now, 5) },
    { id: '7', label: t('pathway.nowNext.inWeek', 'In 1 week'), iso: endOfDayIn(now, 7) },
    { id: '14', label: t('pathway.nowNext.inWeeks2', 'In 2 weeks'), iso: endOfDayIn(now, 14) },
  ];
}

/** The chip a planned step starts with. */
export const defaultPlanChip = (stage: Step): string => (stage === 'proposals' ? '7' : '5');
