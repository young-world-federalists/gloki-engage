// A vote's calendar file (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TFunction } from '../i18n';
import { closeEntryFor, closeIcs, closesIcs, type CloseEntry, type ClosingVote } from './calendar.ts';

const entry: CloseEntry = {
  issueId: 'ab12',
  closesAt: '2027-01-09T15:00:00Z',
  link: 'https://app.example.org/initiative/_/_/c/ab12',
  words: { summary: 'Voting closes: Clean water', description: 'Vote before then.' },
  stamp: Date.UTC(2027, 0, 2, 8, 30),
};
/** The file's lines with folded lines joined again. */
const lines = (ics: string): string[] => ics.replace(/\r\n /g, '').split('\r\n');
const line = (ics: string, name: string): string | undefined => lines(ics).find((l) => l.startsWith(`${name}:`));

test('a known entry gives an exact file', () => {
  assert.equal(closeIcs(entry), [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gloki//Vote//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:close.ab12@gloki',
    'DTSTAMP:20270102T083000Z',
    'DTSTART:20270109T143000Z',
    'DTEND:20270109T150000Z',
    'SUMMARY:Voting closes: Clean water',
    'DESCRIPTION:Vote before then.',
    'URL:https://app.example.org/initiative/_/_/c/ab12',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Voting closes: Clean water',
    'TRIGGER:-P1D',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Voting closes: Clean water',
    'TRIGGER:-PT90M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n'));
});

test('a time with an offset is written in UTC', () => {
  assert.equal(line(closeIcs({ ...entry, closesAt: '2027-01-09T18:00:00+03:00' }), 'DTEND'), 'DTEND:20270109T150000Z');
});

test('commas, semicolons, backslashes and line breaks are escaped', () => {
  const ics = closeIcs({ ...entry, words: { ...entry.words, summary: 'a, b; c\\d\r\nEND:VEVENT\u0007' } });
  assert.equal(line(ics, 'SUMMARY'), 'SUMMARY:a\\, b\\; c\\\\d\\nEND:VEVENT');
  assert.equal(lines(ics).filter((l) => l === 'END:VEVENT').length, 1);
});

test('long lines are folded at 75 octets and no character is cut', () => {
  for (const char of ['x', 'é', '水', '🌍']) {
    const summary = `Voting closes: ${char.repeat(120)}`;
    const ics = closeIcs({ ...entry, words: { ...entry.words, summary } });
    for (const l of ics.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l);
    assert.equal(line(ics, 'SUMMARY'), `SUMMARY:${summary}`);
    assert.ok(!ics.includes('\ufffd'));
  }
});

test('a time that cannot be read, or names no zone, gives no file', () => {
  for (const closesAt of ['', 'soon', '2027-13-40T15:00:00Z', '2027-01-09T15:00:00']) assert.equal(closeIcs({ ...entry, closesAt }), '');
});

test('a link that is not a plain https address is left out', () => {
  for (const link of ['', 'http://localhost:5105/', 'javascript:alert(1)', 'https://a.org/\r\nATTENDEE:x']) {
    assert.equal(line(closeIcs({ ...entry, link }), 'URL'), undefined);
  }
});

test('the same issue gives the same UID, whatever its words and time', () => {
  const later = closeIcs({ ...entry, closesAt: '2027-02-01T10:00:00Z', words: { summary: 'x', description: 'y' }, stamp: 0 });
  assert.equal(line(later, 'UID'), line(closeIcs(entry), 'UID'));
});

test('only a community known to be open puts the title and the issue link in the file', () => {
  const t = ((_key: string, text: string, vars: Record<string, string> = {}) =>
    text.replace(/\{(\w+)\}/g, (_whole, name: string) => vars[name])) as TFunction;
  const vote: ClosingVote = {
    issueId: 'ab12',
    closesAt: entry.closesAt,
    title: 'Clean water',
    issueLink: 'https://app.example.org/initiative/_/_/c/ab12',
    appLink: 'https://app.example.org/',
    membersOnly: false,
  };
  const open = closeIcs(closeEntryFor(vote, t));
  assert.equal(line(open, 'SUMMARY'), 'SUMMARY:Voting closes: Clean water');
  assert.equal(line(open, 'URL'), `URL:${vote.issueLink}`);
  assert.equal(line(open, 'UID'), 'UID:close.ab12@gloki');
  for (const membersOnly of [true, null]) {
    const ics = closeIcs(closeEntryFor({ ...vote, membersOnly }, t));
    assert.equal(line(ics, 'SUMMARY'), 'SUMMARY:Gloki: voting closes');
    assert.equal(line(ics, 'URL'), `URL:${vote.appLink}`);
    assert.ok(!lines(ics).join('').includes('Clean water'));
    assert.ok(!lines(ics).join('').includes('/initiative/'));
    // Nor the issue's id, in its hidden UID; still one UID per issue, so a second tap replaces the entry.
    assert.ok(!ics.includes('ab12'));
    assert.match(line(ics, 'UID') ?? '', /^UID:close\.[0-9a-f]{32}@gloki$/);
    const moved = closeIcs(closeEntryFor({ ...vote, membersOnly, title: 'x', closesAt: '2027-02-01T10:00:00Z' }, t));
    assert.equal(line(moved, 'UID'), line(ics, 'UID'));
    assert.notEqual(line(closeIcs(closeEntryFor({ ...vote, membersOnly, issueId: 'cd34' }, t)), 'UID'), line(ics, 'UID'));
  }
});

test('one file can hold several votes; an entry with an unreadable time is left out', () => {
  const second: CloseEntry = { ...entry, issueId: 'cd34', closesAt: '2027-01-12T18:00:00+01:00', words: { summary: 'Gloki: voting closes', description: 'Open Gloki.' } };
  const ics = closesIcs([entry, { ...entry, issueId: 'bad', closesAt: 'next week' }, second]);
  const all = lines(ics);
  assert.equal(all.filter((l) => l === 'BEGIN:VEVENT').length, 2);
  assert.equal(all.filter((l) => l === 'BEGIN:VCALENDAR').length, 1);
  assert.deepEqual(all.filter((l) => l.startsWith('UID:')), ['UID:close.ab12@gloki', 'UID:close.cd34@gloki']);
  assert.ok(all.includes('DTEND:20270112T170000Z'));
  assert.equal(closesIcs([{ ...entry, closesAt: 'never' }]), '');
  assert.equal(closesIcs([]), '');
  // One vote alone gives the same file either way.
  assert.equal(closesIcs([entry]), closeIcs(entry));
});
