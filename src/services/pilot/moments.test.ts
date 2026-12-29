// Calendar files and the reminder kit (docs/PILOT.md, decision 14).
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENGLISH, FRENCH, PHRASES, SWAHILI, httpsLink, icsFor, momentTitle, momentsOf, nextMoment, parseIsoTime, reminderKit, resultMessage, stillToCome, wholeKit } from './moments.ts';
import { defaultSettings } from './rules.ts';
import type { Moment, Round } from './types.ts';

const ID = `0x${'30478507feb8c64f'.repeat(4)}`;
const link = `https://young-world-federalists.github.io/gloki-engage/round/${encodeURIComponent('https://node1.globaldemocracyinitiative.org')}/0x${'a'.repeat(40)}/${ID}/${ID}`;
const call = 'https://us02web.zoom.us/j/81234567890?pwd=abcdefghijklmnopqrstuvwxyz012345.1';
const at = '2027-05-10T17:00:00Z';
const moments: Moment[] = [
  { key: 'reveal', at: '2027-05-28T18:15:00+02:00', link: call },
  { key: 'kickoff', at, minutes: 60, link: call },
  { key: 'clinic', at: '2027-05-17T17:00:00Z' },
  { key: 'voteOpens', at: '2027-05-24T17:00:00Z', link: call },
];
const round = {
  title: 'Which resolution do we take to the World Federalist Movement Congress?',
  ref: { server: 's', agent: 'a', community: 'c', round: ID },
  settings: { ...defaultSettings('2027-05-24T16:00:00Z', '2027-05-28T16:00:00Z'), moments },
} as Round;
const stamp = Date.parse('2027-05-01T08:09:10Z');

/** A small reader for our own output: CRLF ends, unfolding, unescaping. */
function readIcs(file: string) {
  assert.ok(file.endsWith('\r\n'));
  const physical = file.slice(0, -2).split('\r\n');
  for (const line of physical) {
    assert.ok(!/[\r\n]/.test(line), 'a bare line break');
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `${Buffer.byteLength(line, 'utf8')} octets`);
    assert.ok(!/\ufffd|\p{Surrogate}/u.test(line), 'a cut character');
  }
  const lines = physical.join('\r\n').replace(/\r\n /g, '').split('\r\n').map((line) => {
    const colon = line.indexOf(':');
    const raw = line.slice(colon + 1);
    return { name: line.slice(0, colon), raw, text: raw.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c)) };
  });
  return { physical, lines, all: (name: string) => lines.filter((l) => l.name === name), one: (name: string) => lines.find((l) => l.name === name)?.text };
}

test('a time must name its zone and exist', () => {
  assert.equal(parseIsoTime('2027-05-24T16:00:00Z'), Date.UTC(2027, 4, 24, 16));
  assert.equal(parseIsoTime('2027-05-24T18:00+02:00'), Date.UTC(2027, 4, 24, 16));
  for (const bad of ['2027-05-24', '2027-05-24T16:00', '2027-02-29T10:00Z', '2027-13-01T10:00Z', '2027-05-24T24:00Z', '2027-05-24T10:61Z', 'x', 5, null]) {
    assert.equal(parseIsoTime(bad), null, String(bad));
  }
});

test('only a plain https link is a link', () => {
  assert.equal(httpsLink(call), call);
  for (const bad of ['http://a.example', 'javascript:alert(1)', 'https://', 'https://a b.example', 'https://a.example/\r\nX:1', 'https://u:p@a.example', 'https://a.example/"x', 5, undefined]) {
    assert.equal(httpsLink(bad), '', String(bad));
  }
});

test('moments come in time order, and a running one is still the next', () => {
  assert.deepEqual(momentsOf(round).map((m) => m.key), ['kickoff', 'clinic', 'voteOpens', 'reveal']);
  const start = Date.parse(at);
  assert.equal(nextMoment(round, start + 60 * 60_000 - 1)?.key, 'kickoff');
  assert.equal(nextMoment(round, start + 60 * 60_000)?.key, 'clinic');
  assert.equal(nextMoment(round, Date.parse('2028-01-01T00:00:00Z')), null);
});

test('once the round has its ballot, what leads up to the vote is no longer announced', () => {
  const ballot = { v: 1 as const, server: 's', agent: 'a', contract: ID, deciding: 1, comparison: 2 };
  const keys = (list: { key: string }[]) => list.map((m) => m.key);
  assert.deepEqual(stillToCome({ ballot: null }, momentsOf(round)), momentsOf(round));
  assert.deepEqual(stillToCome({ ballot: null }, wholeKit(round, link)), wholeKit(round, link));
  assert.deepEqual(keys(stillToCome({ ballot }, momentsOf(round))), ['kickoff', 'reveal']);
  assert.deepEqual(keys(stillToCome({ ballot }, wholeKit(round, link))), ['kickoff', 'votingOpen', 'lastDay', 'reveal', 'chooseName']);
  // An organizer's own moment stays.
  assert.deepEqual(keys(stillToCome({ ballot }, [{ key: 'Evening call' }])), ['Evening call']);
});

test('a calendar file has one event, in UTC, with an alarm half an hour before', () => {
  const ics = readIcs(icsFor(moments[1], round, link, undefined, { stamp }));
  assert.deepEqual(ics.physical.slice(0, 3), ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gloki//Pilot round//EN']);
  assert.equal(ics.lines.at(-1)?.raw, 'VCALENDAR');
  assert.deepEqual(ics.all('BEGIN').map((l) => l.raw), ['VCALENDAR', 'VEVENT', 'VALARM']);
  assert.deepEqual(ics.all('END').map((l) => l.raw), ['VALARM', 'VEVENT', 'VCALENDAR']);
  assert.equal(ics.one('DTSTAMP'), '20270501T080910Z');
  assert.equal(ics.one('DTSTART'), '20270510T170000Z');
  assert.equal(ics.one('DTEND'), '20270510T180000Z');
  assert.equal(ics.one('TRIGGER'), '-PT30M');
  assert.equal(ics.one('URL'), call);
  assert.equal(ics.one('SUMMARY'), `Kickoff call: ${round.title}`);
  assert.equal(ics.one('DESCRIPTION'), `${round.title}\nCall: ${call}\nRound: ${link}`);
  // A zone other than UTC is turned into UTC, and 45 minutes is the default length.
  const reveal = readIcs(icsFor(moments[0], round));
  assert.equal(reveal.one('DTSTART'), '20270528T161500Z');
  assert.equal(reveal.one('DTEND'), '20270528T170000Z');
});

test('the entry keeps its identity when its time changes, and differs between moments', () => {
  const uid = (m: Moment) => readIcs(icsFor(m, round, link)).one('UID');
  assert.equal(uid(moments[1]), uid({ ...moments[1], at: '2027-05-11T17:00:00Z' }));
  assert.notEqual(uid(moments[1]), uid(moments[2]));
  assert.match(uid({ key: 'Café; chat', at }) ?? '', /^[\w.@-]+$/);
});

test('text is escaped, folded between characters, and cannot add a line of its own', () => {
  const nasty = `Peace, justice; "one" \\ world\r\nBEGIN:VEVENT\r\nX:1 ${'ሰላም 👩🏽‍🚀 é'.repeat(20)}`;
  const file = icsFor({ key: 'Own, moment', at, link: 'https://a.example/\r\nATTACH:x' }, { ...round, title: nasty }, link, undefined, { stamp });
  const ics = readIcs(file);
  assert.equal(ics.one('SUMMARY'), `Own, moment: ${nasty.replace(/\r\n/g, ' ')}`);
  assert.match(ics.lines.find((l) => l.name === 'SUMMARY')?.raw ?? '', /^Own\\, moment: Peace\\, justice\\; "one" \\\\ world BEGIN/);
  assert.equal(ics.all('BEGIN').length, 3);
  assert.equal(ics.all('ATTACH').length, 0);
  assert.equal(ics.one('URL'), link); // no usable call link: the round's page
  assert.equal(readIcs(icsFor(moments[2], round, 'http://localhost:7173/x')).all('URL').length, 0);
  assert.equal(icsFor({ key: 'kickoff', at: 'soon' }, round, link), '');
});

test('the kit has a message per moment and per deadline, in the order to send them', () => {
  const kit = reminderKit(round, link);
  assert.deepEqual(kit.map((m) => [m.key, m.sendAt]), [
    ['kickoff', '2027-05-09T17:00:00.000Z'],
    ['clinic', '2027-05-16T17:00:00.000Z'],
    ['joinBy', '2027-05-22T16:00:00.000Z'],
    ['voteOpens', '2027-05-23T17:00:00.000Z'],
    ['lastDay', '2027-05-27T16:00:00.000Z'],
    ['reveal', '2027-05-27T16:15:00.000Z'],
  ]);
  assert.ok(kit[0].text.includes('Monday 10 May 2027, 17:00 UTC'));
  assert.ok(kit[5].text.includes('Friday 28 May 2027, 16:15 UTC'));
  assert.equal(kit[0].title, 'Kickoff call');
});

test('every message in every language is under 500 characters beside the line for iPhones, and carries the whole link', () => {
  const when = { en: 'Monday 10 May 2027, 17:00 UTC', fr: 'lundi 10 mai 2027, 17:00 UTC', sw: 'Jumatatu 10 Mei 2027, saa 17:00 UTC' };
  const long = { ...round, title: `${round.title} `.repeat(5) };
  for (const lang of ['en', 'fr', 'sw'] as const) {
    for (const r of [round, long]) {
      const kit = reminderKit(r, link, undefined, { phrases: PHRASES[lang] });
      assert.equal(kit.length, 6);
      assert.ok(kit[0].text.includes(when[lang]), kit[0].text);
      for (const message of kit) {
        const without = message.text.replace(`\n${PHRASES[lang].homeScreen}\n`, '\n');
        assert.notEqual(without, message.text, `${lang} ${message.key}: no line for iPhones`);
        assert.ok(without.length < 500, `${lang} ${message.key}: ${without.length}`);
        assert.ok(message.text.includes(link) && message.text.includes(PHRASES[lang].localTime));
        assert.ok(!/\{\w+\}/.test(message.text), message.text);
      }
    }
    // With an ordinary link there is room for the call and the whole question.
    const short = reminderKit(round, 'https://example.org/r/1', undefined, { phrases: PHRASES[lang] })[0].text;
    assert.ok(short.includes(call) && short.includes(round.title), short);
  }
});

test('the message that the result is out carries the whole public link, in every language', () => {
  const page = link.replace('/round/', '/result/');
  for (const lang of ['en', 'fr', 'sw'] as const) {
    const phrases = PHRASES[lang];
    const { key, title, text } = resultMessage(round, page, undefined, { phrases });
    assert.deepEqual([key, title], ['resultOut', phrases.resultOut]);
    assert.ok(text.includes(round.title) && text.endsWith(page), text);
    const long = resultMessage({ title: `${round.title} `.repeat(9) }, page, undefined, { phrases }).text;
    assert.ok(long.length < 500 && long.endsWith(page) && !/\{\w+\}/.test(long), long);
  }
  assert.equal(resultMessage(round, page, (k) => `[${k}]`).title, '[pilot.moments.resultOut]');
});

test('the three languages have the same phrases with the same tokens, and no dash as punctuation', () => {
  // The line for iPhones is on top of the 500 characters: a message still fits a chat.
  for (const lang of ['en', 'fr', 'sw'] as const) assert.ok(PHRASES[lang].homeScreen.length < 130, lang);
  const tokens = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  for (const other of [FRENCH, SWAHILI]) {
    assert.deepEqual(Object.keys(other), Object.keys(ENGLISH));
    for (const key of Object.keys(ENGLISH) as (keyof typeof ENGLISH)[]) {
      assert.deepEqual(tokens(other[key]), tokens(ENGLISH[key]), key);
      assert.doesNotMatch(other[key], /[–—]/);
    }
    assert.equal(other.weekdays.split(',').length, 7);
    assert.equal(other.months.split(',').length, 12);
  }
});

test('phrases win over the app’s own t, which is used when none are given', () => {
  const say = (key: string) => `[${key}]`;
  assert.equal(reminderKit(round, link, say)[0].title, '[pilot.moments.kickoff]');
  assert.equal(reminderKit(round, link, say, { phrases: FRENCH })[0].title, FRENCH.kickoff);
  assert.equal(momentTitle('clinic', SWAHILI), SWAHILI.clinic);
  assert.equal(momentTitle('toString'), 'toString');
});
