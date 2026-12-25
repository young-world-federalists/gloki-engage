import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareMessage, type ShareInput, type Translator } from './messages.ts';
import { interpolate, translatePlural } from '../../i18n/plural.ts';
import type { Dictionary, Locale } from '../../i18n/types.ts';

// Read by address: TypeScript takes a file named `*.d.ts` for a declaration file and refuses to import it.
const strings = async (locale: string): Promise<Dictionary> =>
  ((await import(new URL(`../../i18n/council/${locale}.d.ts`, import.meta.url).href)) as { default: Dictionary }).default;
const frD = await strings('fr');
const swD = await strings('sw');

function translator(locale: Locale, dict: Dictionary): Translator {
  return {
    t: (key, en, vars) => interpolate(dict[key] ?? en ?? key, vars),
    tn: (key, n, forms, vars) => translatePlural(dict, locale, key, n, forms, vars),
  };
}
const EN = translator('en', {});
const ALL: [Locale, Translator][] = [['en', EN], ['fr', translator('fr', frD)], ['sw', translator('sw', swD)]];

const LINK = 'https://gloki.example/mandate/c/i';
type Result = Extract<ShareInput, { kind: 'result' }>;
const RESULT: Result = {
  kind: 'result',
  title: 'Water points break down every dry season.',
  community: 'Kibera Youth',
  membersOnly: false,
  link: LINK,
  outcome: 'winner',
  winner: 'Train two people per pump.',
  voted: 5,
  of: 8,
  secret: false,
};
const say = (over: Partial<Result>) => shareMessage({ ...RESULT, ...over }, EN);

test('an open community: title, winner, turnout, then the link alone', () => {
  assert.equal(say({}),
    `Kibera Youth voted on “Water points break down every dry season”. Most hearts: “Train two people per pump”. 5 of 8 who could vote voted. Open vote, not audited, not binding.\n${LINK}`);
  assert.equal(say({ secret: true }),
    `Kibera Youth voted on “Water points break down every dry season”. Most hearts: “Train two people per pump”. 5 of 8 who could vote voted. Secret vote, not audited, not binding.\n${LINK}`);
});

test('an open community, no winner', () => {
  for (const outcome of ['tied', 'empty', 'none'] as const) {
    assert.equal(say({ outcome, winner: '' }),
      `Kibera Youth voted on “Water points break down every dry season”. No solution won. 5 of 8 who could vote voted. Not audited, not binding.\n${LINK}`);
  }
});

test('how many could vote is said only when it is known and fits', () => {
  assert.ok(say({ of: null })?.includes(' 5 people voted. '));
  assert.ok(say({ of: null, voted: 1 })?.includes(' 1 person voted. '));
  assert.ok(say({ of: 4 })?.includes(' 5 people voted. '));
});

test('a winner whose words were not read is not quoted as nothing', () => {
  assert.equal(say({ winner: '' })?.includes('“”'), false);
});

test('members-only: neither the title nor the winner, in any language or outcome', () => {
  assert.equal(say({ membersOnly: true }),
    `Kibera Youth finished a vote on Gloki. 5 of 8 who could vote voted. Not audited, not binding. Members can read the result here:\n${LINK}`);
  for (const [locale, tr] of ALL) {
    for (const outcome of ['winner', 'tied', 'empty', 'none'] as const) {
      for (const eligible of [8, null]) {
        for (const secret of [true, false]) {
          const message = shareMessage({ ...RESULT, membersOnly: true, outcome, of: eligible, secret }, tr) ?? '';
          for (const words of ['Water', 'dry season', 'Train', 'pump']) assert.equal(message.includes(words), false, `${locale}: ${message}`);
        }
      }
    }
    const issue = shareMessage({ ...RESULT, membersOnly: true, kind: 'issue' }, tr) ?? '';
    assert.equal(issue.includes('Water'), false, issue);
    assert.ok(issue.endsWith(`\n${LINK}`));
  }
});

test('every message is whole, with the link alone on its last line, in each language', () => {
  for (const [locale, tr] of ALL) {
    for (const membersOnly of [true, false]) {
      for (const outcome of ['winner', 'none'] as const) {
        for (const voted of [0, 1, 5]) {
          const message = shareMessage({ ...RESULT, membersOnly, outcome, voted }, tr) ?? '';
          assert.equal(/[{}]/.test(message), false, message);
          assert.deepEqual(message.split('\n').slice(1), [LINK]);
          if (locale !== 'en') assert.notEqual(message, shareMessage({ ...RESULT, membersOnly, outcome, voted }, EN));
        }
      }
    }
  }
  assert.ok(say({ community: '' })?.startsWith('A community voted on '));
  assert.equal(shareMessage({ ...RESULT, kind: 'issue' }, EN),
    `“Water points break down every dry season” is an issue in Kibera Youth on Gloki. Read it here:\n${LINK}`);
});
