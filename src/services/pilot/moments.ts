// The round's live moments (W7; docs/PILOT.md, decision 14): a calendar file
// per moment, and the organizer's reminder kit. Pure: words come in through
// `say`, the same shape as the app's `t`, so this file knows no language.
import type { Moment, Round } from './types.ts';

/** The app's `t`, passed in. */
export type Say = (key: string, fallback: string, vars?: Record<string, string | number>) => string;

/** A ready message for the organizer to send by WhatsApp or email. */
export interface ReminderMessage {
  /** Which moment or deadline it is for (`kickoff`, `joinBy`, `voteOpens`, `lastDay`, `reveal`, …). */
  key: string;
  /** When to send it, ISO. */
  sendAt: string;
  /** A short title for the organizer's list. */
  title: string;
  /** The message, with its link, ready to paste. */
  text: string;
}

/** The moments of a round in time order, with the two deadlines as moments of their own. */
export function momentsOf(round: Pick<Round, 'settings'>): Moment[] {
  return [...round.settings.moments].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** The next moment from `now`, or null. */
export function nextMoment(round: Pick<Round, 'settings'>, now: number): Moment | null {
  return momentsOf(round).find((m) => Date.parse(m.at) + (m.minutes ?? 45) * 60_000 > now) ?? null;
}

/** An iCalendar file (text/calendar) for one moment. Not built yet: answers an empty string. */
export function icsFor(moment: Moment, round: Pick<Round, 'title' | 'ref'>, link: string, say: Say): string {
  void moment; void round; void link; void say;
  return '';
}

/** The organizer's reminder kit in one language. Not built yet: answers an empty list. */
export function reminderKit(round: Round, link: string, say: Say): ReminderMessage[] {
  void round; void link; void say;
  return [];
}
