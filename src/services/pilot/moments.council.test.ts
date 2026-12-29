// One calendar file for the whole round, and the two reminders no date sets
// off (docs/PILOT.md, "25 December 2026").
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { PHRASES, REMINDER_LIMIT, datesOf, icsFor, icsForAll, momentlessReminders, reminderKit, wholeKit } from './moments.ts';
import { defaultSettings } from './rules.ts';
import type { Moment, Round } from './types.ts';

const ID = `0x${'30478507feb8c64f'.repeat(4)}`;
const link = `https://example.org/round/${encodeURIComponent('https://node.example.org')}/0x${'a'.repeat(40)}/${ID}/${ID}`;
const moments: Moment[] = [
  { key: 'kickoff', at: '2027-05-10T17:00:00Z', minutes: 60, link: 'https://call.example.org/j/1' },
  { key: 'voteOpens', at: '2027-05-24T17:00:00Z' },
  { key: 'Réunion, à part; 2', at: '2027-05-25T17:00:00Z' },
  { key: 'reveal', at: '2027-05-28T18:15:00+02:00', link: 'https://call.example.org/j/2' },
];
const round = {
  title: 'Which resolution, and why; do we take it?',
  ref: { server: 's', agent: 'a', community: 'c', round: ID },
  settings: { ...defaultSettings('2027-05-24T16:00:00Z', '2027-05-28T16:00:00Z'), moments },
} as Round;
const stamp = Date.parse('2027-05-01T08:09:10Z');
const languages = ['en', 'fr', 'sw'] as const;
const all = (file: string, name: string) => file.split('\r\n').filter((line) => line.startsWith(`${name}:`));
const hash = (text: string) => createHash('sha256').update(text).digest('hex');

/** A message without the line for iPhones (29 December 2026), which every message of the kit has just before its link. */
const withoutHome = (text: string, lang: (typeof languages)[number]) => {
  const parts = text.split(`\n${PHRASES[lang].homeScreen}\n`);
  assert.equal(parts.length, 2, text);
  return parts.join('\n');
};

test('the file for the whole round has each moment and both deadlines once, in time order', () => {
  const file = icsForAll(round, link, undefined, { stamp });
  assert.equal(all(file, 'BEGIN').filter((l) => l === 'BEGIN:VCALENDAR').length, 1);
  assert.equal(all(file, 'BEGIN').filter((l) => l === 'BEGIN:VEVENT').length, moments.length + 2);
  assert.deepEqual(all(file, 'DTSTART'), [
    'DTSTART:20270510T170000Z', 'DTSTART:20270524T160000Z', 'DTSTART:20270524T170000Z',
    'DTSTART:20270525T170000Z', 'DTSTART:20270528T160000Z', 'DTSTART:20270528T161500Z',
  ]);
  for (const line of file.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line);
});

test('once voting is open, the file no longer has the end of writing or the opening of the vote', () => {
  const ballot = { v: 1 as const, server: 's', agent: 'a', contract: ID, deciding: 1, comparison: 2 };
  assert.deepEqual(all(icsForAll({ ...round, ballot }, link, undefined, { stamp }), 'DTSTART'), [
    'DTSTART:20270510T170000Z', 'DTSTART:20270525T170000Z', 'DTSTART:20270528T160000Z', 'DTSTART:20270528T161500Z',
  ]);
});

test('an entry has the UID its own file gives it, so adding both files keeps one of each', () => {
  const uids = all(icsForAll(round, link, undefined, { stamp }), 'UID');
  assert.equal(new Set(uids).size, uids.length);
  assert.deepEqual(uids, datesOf(round).flatMap((m) => all(icsFor(m, round, link, undefined, { stamp }), 'UID')));
});

test('a date that cannot be read is left out, a key that comes twice is one entry, and no date gives no file', () => {
  const withSettings = (over: Partial<Round['settings']>) => ({ ...round, settings: { ...round.settings, ...over } });
  assert.deepEqual(datesOf(withSettings({ joinBy: 'soon', moments: [moments[0], { key: 'x', at: '2027-05-24' }] })).map((m) => m.key), ['kickoff', 'lastDay']);
  assert.deepEqual(datesOf(withSettings({ moments: [moments[0], { ...moments[0], at: '2027-05-11T17:00:00Z' }] })).map((m) => m.key), ['kickoff', 'joinBy', 'lastDay']);
  assert.equal(icsForAll(withSettings({ joinBy: '', voteCloses: '', moments: [] }), link), '');
});

test('the two messages: voting is open (no fixed time), and choose your name (when voting closes)', () => {
  for (const lang of languages) {
    const kit = momentlessReminders(round, link, undefined, { phrases: PHRASES[lang] });
    assert.deepEqual(kit.map((m) => [m.key, m.sendAt]), [['votingOpen', ''], ['chooseName', '2027-05-28T16:00:00.000Z']]);
    for (const m of kit) {
      assert.ok(m.text.includes(round.title) && m.text.endsWith(link), m.text);
      assert.ok(withoutHome(m.text, lang).length < REMINDER_LIMIT);
      assert.ok(!/[–—]|\{\w+\}/.test(m.text + m.title), m.text);
    }
  }
  const longest = momentlessReminders({ ...round, title: 'é'.repeat(200) }, link, undefined, { phrases: PHRASES.fr });
  for (const m of longest) assert.ok(withoutHome(m.text, 'fr').length < REMINDER_LIMIT && m.text.endsWith(link) && m.text.includes('…'), m.text);
  assert.deepEqual(momentlessReminders({ ...round, settings: { ...round.settings, voteCloses: '' } }, link), []);
});

test('the whole kit is the old kit, unchanged, with the two messages in their places', () => {
  const kit = wholeKit(round, link);
  const added = ['votingOpen', 'chooseName'];
  assert.deepEqual(kit.filter((m) => !added.includes(m.key)), reminderKit(round, link));
  const keys = kit.map((m) => m.key);
  assert.ok(keys.indexOf('votingOpen') > keys.indexOf('joinBy') && keys.indexOf('votingOpen') < keys.indexOf('chooseName'), keys.join());
});

test('the calendar files and messages from before 25 December 2026 have not changed by a character, but for the line for iPhones', () => {
  const before: Record<string, [string, string]> = {
    en: ['067d1450d68fe2bbb2ac27dca9b4c7da7d943f7b499e52dd4ca1c658d3f65e9a', '954263eb809e14661120d7e755b247561eb5cf19601505dbfcefe18f9ac3c34b'],
    fr: ['a0d1600cc3531d50472d968f590e0c5133cb9df72bd87eaf3b35ce5fb9c9be8c', 'a24eca98739cb245ee9353d36c5333d4f00d80e30cea4d41603fda0f28885cfc'],
    sw: ['9ea4f7fb3f9cc0489761eba64af123942c4b383abb6f3b5ef81b91f4fc8e6be8', '1cd1ed315ad8304d45bbe6131774371df649d1a4cbf49bd5c011dd12caacd4ae'],
  };
  for (const lang of languages) {
    const phrases = PHRASES[lang];
    assert.deepEqual([
      hash(moments.map((m) => icsFor(m, round, link, undefined, { phrases, stamp })).join('\n')),
      hash(JSON.stringify(reminderKit(round, link, undefined, { phrases }).map((m) => ({ ...m, text: withoutHome(m.text, lang) })))),
    ], before[lang], lang);
  }
});
