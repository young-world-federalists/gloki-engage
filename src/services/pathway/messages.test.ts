import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareMessage, shareNotes, type ShareInput, type Translator } from './messages.ts';
import { interpolate, translatePlural } from '../../i18n/plural.ts';
import type { Dictionary, Locale } from '../../i18n/types.ts';
import fr from '../../i18n/fr.ts';
import sw from '../../i18n/sw.ts';
import frShare from '../../i18n/pathway/fr.share.ts';
import swShare from '../../i18n/pathway/sw.share.ts';
import frP from '../../i18n/council/fr-p.ts';
import swP from '../../i18n/council/sw-p.ts';
import type { Step } from '../../types/pathway';

function translator(locale: Locale, dict: Dictionary): Translator {
  return {
    t: (key, en, vars) => interpolate(dict[key] ?? en ?? key, vars),
    tn: (key, n, forms, vars) => translatePlural(dict, locale, key, n, forms, vars),
  };
}
const EN = translator('en', {});
const LANGS: [Locale, Translator][] = [
  ['en', EN],
  ['fr', translator('fr', { ...fr, ...frShare, ...frP })],
  ['sw', translator('sw', { ...sw, ...swShare, ...swP })],
];

const TITLE = 'Water points break down every dry season.';
const TEXT = 'The pumps in Kibera stop working each February';
const LINK = 'https://gloki.example/initiative/h/a/c/i';
const base = { title: TITLE, community: 'Kibera Youth', link: LINK };
const STEPS: Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
const FIXED = { kind: 'fixed' as const, date: 'Fri 9 Jan, 18:00 EAT' };

/** Every message there is, for one kind of community. */
function everyInput(membersOnly: boolean): ShareInput[] {
  const all: ShareInput[] = [];
  for (const stage of STEPS) {
    for (const close of [FIXED, { kind: 'advisory' as const, date: 'Fri 9 Jan' }, null]) {
      all.push({ ...base, membersOnly, kind: 'tellMembers', stage, close });
      for (const turnout of [{ voted: 0, of: 7 }, { voted: 1, of: 7 }, { voted: 3, of: 7 }, null]) {
        all.push({ ...base, membersOnly, kind: 'remindPeople', stage, close, turnout });
      }
    }
    for (const ready of [
      { why: 'seconded' as const, up: 4, members: 7 },
      { why: 'seconded' as const, up: 1, members: 1 },
      { why: 'planPassed' as const, date: 'Mon 5 Jan' },
      { why: 'votingClosed' as const, date: 'Fri 9 Jan, 18:00 EAT' },
      { why: 'allVoted' as const },
    ]) {
      for (const onlyThem of [true, false]) {
        all.push({ ...base, membersOnly, kind: 'remindMover', firstName: 'Amina', next: stage, ready, onlyThem });
      }
    }
  }
  all.push({ ...base, membersOnly, kind: 'askBackers' });
  for (const missing of [1, 2, 5]) all.push({ ...base, membersOnly, kind: 'askSeconders', missing }, { ...base, membersOnly, short: true, kind: 'askSeconders', missing });
  return all;
}

test('the English messages read as the plan words them', () => {
  const say = (input: ShareInput) => shareMessage(input, EN);
  const open = { ...base, membersOnly: false };
  assert.equal(say({ ...open, kind: 'tellMembers', stage: 'discussion' }),
    `“Water points break down every dry season” in Kibera Youth has moved to Causes. Add the causes you see. ${LINK}`);
  assert.equal(say({ ...open, kind: 'tellMembers', stage: 'proposals' }),
    `“Water points break down every dry season” in Kibera Youth has moved to Solutions. Add solutions and back the ones you want. ${LINK}`);
  assert.equal(say({ ...open, kind: 'tellMembers', stage: 'vote', close: FIXED }),
    `“Water points break down every dry season” in Kibera Youth has moved to Vote. Voting closes Fri 9 Jan, 18:00 EAT. ${LINK}`);
  assert.equal(say({ ...open, kind: 'tellMembers', stage: 'vote' }),
    `“Water points break down every dry season” in Kibera Youth has moved to Vote. Give hearts to the solutions you want. ${LINK}`);
  assert.equal(say({ ...open, kind: 'tellMembers', stage: 'mandate' }),
    `“Water points break down every dry season” in Kibera Youth has moved to Mandate. See the result. ${LINK}`);
  assert.equal(say({ ...open, kind: 'tellMembers', stage: 'problem' }), null);
  assert.equal(say({ ...open, kind: 'remindMover', firstName: 'Amina', next: 'discussion', ready: { why: 'seconded', up: 4, members: 7 }, onlyThem: true }),
    `Hi Amina, “Water points break down every dry season” on Gloki looks ready to move to Causes: seconded by 4 of the 7 members. Only you can move it to the next step: ${LINK}`);
  assert.equal(say({ ...open, kind: 'remindPeople', stage: 'discussion' }),
    `Add a cause to “Water points break down every dry season” in Kibera Youth. ${LINK}`);
  assert.equal(say({ ...open, kind: 'remindPeople', stage: 'proposals' }),
    `Add or back a solution for “Water points break down every dry season” in Kibera Youth. ${LINK}`);
  assert.equal(say({ ...open, kind: 'remindPeople', stage: 'vote', close: FIXED, turnout: { voted: 3, of: 7 } }),
    `Vote on “Water points break down every dry season” in Kibera Youth. Voting closes Fri 9 Jan, 18:00 EAT. 3 of 7 have voted so far. ${LINK}`);
  assert.equal(say({ ...open, kind: 'remindPeople', stage: 'mandate' }), null);
  assert.equal(say({ ...open, kind: 'askBackers' }),
    `I added a solution to “Water points break down every dry season” in Kibera Youth. It needs one backer other than me to go on the ballot. ${LINK}`);
  assert.equal(say({ ...open, kind: 'askSeconders', missing: 1 }),
    `“Water points break down every dry season” in Kibera Youth needs 1 more member to second it before it can move on. Do you share this problem? ${LINK}`);
  assert.equal(say({ ...open, kind: 'askSeconders', missing: 3 }),
    `“Water points break down every dry season” in Kibera Youth needs 3 more members to second it before it can move on. Do you share this problem? ${LINK}`);
  assert.equal(say({ ...base, membersOnly: true, kind: 'askSeconders', missing: 2 }),
    `An issue in Kibera Youth needs 2 more members to second it before it can move on. Do you share this problem? ${LINK}`);
  // A short issue's button reads "This matters to me": its message never says "second it" (causes-7).
  assert.equal(say({ ...open, short: true, kind: 'askSeconders', missing: 1 }),
    `“Water points break down every dry season” in Kibera Youth needs 1 more member to say it matters before solutions can open. Does it matter to you? ${LINK}`);
  assert.equal(say({ ...base, membersOnly: true, short: true, kind: 'askSeconders', missing: 2 }),
    `An issue in Kibera Youth needs 2 more members to say it matters before solutions can open. Does it matter to you? ${LINK}`);
  assert.deepEqual(shareNotes(false, EN), ['Gloki sends no messages itself.']);
  // A short date ending in an abbreviation's dot does not get a second stop.
  assert.equal(shareMessage({ ...open, kind: 'remindPeople', stage: 'vote', close: { kind: 'advisory', date: 'ven. 9 janv.' } }, LANGS[1][1]),
    `Votez sur « Water points break down every dry season » dans Kibera Youth. Fin prévue le ven. 9 janv. ${LINK}`);
});

test('members-only messages never carry the title or the text, in any language', () => {
  for (const [locale, tr] of LANGS) {
    for (const input of everyInput(true)) {
      const message = shareMessage({ ...input, title: `${TITLE} ${TEXT}` }, tr);
      if (message === null) continue;
      for (const words of ['Water points', 'dry season', 'Kibera stop', 'pumps']) {
        assert.equal(message.includes(words), false, `${locale}: ${message}`);
      }
      assert.ok(message.includes(LINK), `${locale}: ${message}`);
    }
  }
  assert.equal(shareMessage({ ...base, membersOnly: true, kind: 'tellMembers', stage: 'vote', close: FIXED }, EN),
    `An issue in Kibera Youth has moved to Vote. Voting closes Fri 9 Jan, 18:00 EAT. ${LINK}`);
  assert.deepEqual(shareNotes(true, EN), ['This goes to WhatsApp, outside Gloki.', 'Gloki sends no messages itself.']);
});

test('every message is whole in French and Swahili, and not left in English', () => {
  for (const [locale, tr] of LANGS) {
    for (const membersOnly of [false, true]) {
      for (const input of everyInput(membersOnly)) {
        const message = shareMessage(input, tr);
        const english = shareMessage(input, EN);
        assert.equal(message === null, english === null);
        if (message === null) continue;
        assert.equal(/\{\w+\}/.test(message), false, `${locale}: ${message}`);
        if (locale !== 'en') assert.notEqual(message, english, `${locale}: ${message}`);
      }
      for (const note of shareNotes(membersOnly, tr)) assert.equal(/\{\w+\}/.test(note), false);
    }
  }
});

test('counts agree with their number', () => {
  const vote = (voted: number, [, tr]: [Locale, Translator]) =>
    shareMessage({ ...base, membersOnly: false, kind: 'remindPeople', stage: 'vote', close: null, turnout: { voted, of: 7 } }, tr);
  assert.ok(vote(1, LANGS[0])?.includes('1 of 7 has voted so far.'));
  assert.ok(vote(1, LANGS[1])?.includes("1 sur 7 a voté pour l'instant."));
  assert.ok(vote(0, LANGS[1])?.includes("0 sur 7 a voté pour l'instant."));
  assert.ok(vote(2, LANGS[1])?.includes("2 sur 7 ont voté pour l'instant."));
  assert.ok(vote(1, LANGS[2])?.includes('1 kati ya 7 amepiga kura hadi sasa.'));
  const seconds = (missing: number, [, tr]: [Locale, Translator]) =>
    shareMessage({ ...base, membersOnly: false, kind: 'askSeconders', missing }, tr);
  assert.ok(seconds(1, LANGS[1])?.includes('par 1 membre pour'));
  assert.ok(seconds(2, LANGS[1])?.includes('par 2 membres pour'));
  assert.ok(seconds(1, LANGS[2])?.includes('na mwanachama 1 zaidi'));
  assert.ok(seconds(4, LANGS[2])?.includes('na wanachama 4 zaidi'));
});

test('a long title is cut at a word, and never carries a line break', () => {
  const long = `${'A very long problem statement '.repeat(10)}\nwith a second line.`;
  const message = shareMessage({ ...base, title: long, membersOnly: false, kind: 'askBackers' }, EN) ?? '';
  const quoted = message.slice(message.indexOf('“') + 1, message.indexOf('”'));
  assert.ok(quoted.length <= 120, quoted);
  assert.ok(quoted.endsWith('…'));
  assert.equal(message.includes('\n'), false);
});
