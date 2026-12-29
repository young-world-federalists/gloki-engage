// The calendar file for a vote's closing time: one entry a member adds to
// their own phone's calendar. Pure: no network, no storage, nothing from the
// app's i18n at run time, so Node's test runner reads it (npm run test:council).
//
// A phone's calendar is often shared, or synced to an employer's account. So
// the entry of a members-only community (or of one whose kind is not known)
// names neither the issue nor the community, and links to the app's front page;
// its hidden UID is a one-way hash of the issue's id.
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { TFunction } from '../i18n';

export interface CloseEntry {
  /** A stable id for the issue: its contract id, or a one-way hash of it (closeEntryFor). */
  issueId: string;
  /** ISO time the vote closes, with its zone. */
  closesAt: string;
  /** The link the entry carries; https only, else none. */
  link: string;
  /** What the entry says, complete and in the reader's language. */
  words: { summary: string; description: string };
  /** When the file is made, in milliseconds. For tests; defaults to Date.now(). */
  stamp?: number;
}

const MINUTE = 60_000;
/** The entry takes the last half hour of the vote. */
const ENTRY_MINUTES = 30;

const ZONED = /^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/;

const utcStamp = (at: number): string => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, '');

/** RFC 5545, 3.3.11: backslash, semicolon, comma and line breaks are escaped; other control characters go. */
const escaped = (text: string): string =>
  text.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');

const utf8 = new TextEncoder();

/** RFC 5545, 3.1: no line over 75 octets; a continuation starts with one space. Never cuts a character. */
function folded(line: string): string {
  const out: string[] = [];
  let current = '';
  let octets = 0;
  for (const char of line) {
    const size = utf8.encode(char).length;
    if (octets + size > 75) {
      out.push(current);
      current = ' ';
      octets = 1;
    }
    current += char;
    octets += size;
  }
  return [...out, current].join('\r\n');
}

/** One entry's lines (VEVENT), or null when its time cannot be read. */
function eventLines(entry: CloseEntry, stamp: number): string[] | null {
  const closes = ZONED.test(entry.closesAt) ? Date.parse(entry.closesAt) : Number.NaN;
  if (!Number.isFinite(closes)) return null;
  const { summary, description } = entry.words;
  // An alert counts from the start, half an hour before the close: 90 minutes there is two hours before the close.
  const alert = (trigger: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escaped(summary)}`, `TRIGGER:${trigger}`, 'END:VALARM'];
  return [
    'BEGIN:VEVENT',
    `UID:close.${entry.issueId.replace(/[^\w.-]/g, '_')}@gloki`,
    `DTSTAMP:${utcStamp(stamp)}`,
    `DTSTART:${utcStamp(closes - ENTRY_MINUTES * MINUTE)}`,
    `DTEND:${utcStamp(closes)}`,
    `SUMMARY:${escaped(summary)}`,
    `DESCRIPTION:${escaped(description)}`,
    ...(/^https:\/\/[^\s\p{Cc}"<>\\]+$/u.test(entry.link) ? [`URL:${entry.link}`] : []),
    ...alert('-P1D'),
    ...alert('-PT90M'),
    'END:VEVENT',
  ];
}

/**
 * A calendar file (RFC 5545, text/calendar) with one entry per vote, each
 * ending when its vote closes and alerting one day and two hours before that.
 * An entry whose time cannot be read is left out; '' when none is left. The
 * same issue always gives the same UID, so a calendar that honours it replaces
 * the entry instead of adding a second one.
 */
export function closesIcs(entries: readonly CloseEntry[]): string {
  const events = entries.flatMap((entry) => eventLines(entry, entry.stamp ?? Date.now()) ?? []);
  if (events.length === 0) return '';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gloki//Vote//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR',
  ].map((line) => `${folded(line)}\r\n`).join('');
}

/** The calendar file of one vote (closesIcs with one entry). */
export function closeIcs(entry: CloseEntry): string {
  return closesIcs([entry]);
}

export interface ClosingVote {
  issueId: string;
  closesAt: string;
  title: string;
  /** The issue's page. */
  issueLink: string;
  /** The app's front page. */
  appLink: string;
  /** null: not known, treated as members-only. */
  membersOnly: boolean | null;
}

/** Always the same for an issue, so a second tap replaces the entry; the issue's id cannot be read back from it. */
const hiddenId = (issueId: string): string => bytesToHex(sha256(utf8.encode(`gloki calendar ${issueId}`))).slice(0, 32);

/** What the entry for a vote may say: the title and the issue's link only when its community is known to be open. */
export function closeEntryFor(vote: ClosingVote, t: TFunction): CloseEntry {
  const { issueId, closesAt } = vote;
  if (vote.membersOnly !== false) {
    return {
      issueId: hiddenId(issueId),
      closesAt,
      link: vote.appLink,
      words: {
        summary: t('council.e.cal.summaryClosed', 'Gloki: voting closes'),
        description: t('council.e.cal.descriptionClosed', 'A vote in one of your communities closes at this time. Open Gloki to vote.'),
      },
    };
  }
  return {
    issueId,
    closesAt,
    link: vote.issueLink,
    words: {
      summary: t('council.e.cal.summaryOpen', 'Voting closes: {title}', { title: vote.title }),
      description: t('council.e.cal.descriptionOpen', 'Voting on this issue closes at this time. Vote before then.'),
    },
  };
}
