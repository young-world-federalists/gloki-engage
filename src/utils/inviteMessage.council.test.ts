import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  forgetInviteTo, hasAskedToJoin, hasKnocked, inviteWords, noteAskedToJoin, noteKnocked, pendingInvite, rememberInvite, type Invite,
} from './inviteMessage.ts';
import { interpolate } from '../i18n/plural.ts';
import type { TFunction } from '../i18n';
import type { Dictionary } from '../i18n/types.ts';

// Read by address: TypeScript takes a file named `*.d.ts` for a declaration file and refuses to import it.
const strings = async (locale: string): Promise<Dictionary> =>
  ((await import(new URL(`../i18n/council/${locale}-d.ts`, import.meta.url).href)) as { default: Dictionary }).default;
const fr = await strings('fr');
const sw = await strings('sw');

const translator = (dict: Dictionary): TFunction => (key, en, vars) => interpolate(dict[key] ?? en ?? key, vars);
const EN = translator({});
const KEY = 'ab'.repeat(32);

test('a link with a key says who invites, that it is for one person, and for how long', () => {
  assert.equal(inviteWords(EN, { name: 'Kibera Youth', by: 'Amina', key: KEY }, 6),
    'Amina invites you to Kibera Youth on Gloki. Open the link and press Join. The link is for you alone and works for 6 hours.');
  assert.equal(inviteWords(EN, { name: 'Kibera Youth', by: '', key: KEY }, 6),
    'You are invited to Kibera Youth on Gloki. Open the link and press Join. The link is for you alone and works for 6 hours.');
  assert.equal(inviteWords(EN, { name: '', by: 'Amina', key: KEY }, 6),
    'Amina invites you to a community on Gloki. Open the link and press Join. The link is for you alone and works for 6 hours.');
});

test('a link without a key promises nothing about one person or hours', () => {
  assert.equal(inviteWords(EN, { name: 'Kibera Youth', by: 'Amina', key: '' }, 7), 'Join Kibera Youth on Gloki. Open this link and press Join:');
  assert.equal(inviteWords(EN, { name: '', by: '', key: '' }, 7), 'Join my community on Gloki. Open this link and press Join:');
});

test('the words are one line, whole in every language, and never hold the key', () => {
  for (const t of [EN, translator(fr), translator(sw)]) {
    for (const name of ['Kibera Youth', '']) {
      for (const by of ['Amina', '']) {
        for (const key of [KEY, '']) {
          const words = inviteWords(t, { name, by, key }, 6);
          assert.equal(/[\n{}]/.test(words), false, words);
          assert.equal(words.includes(KEY), false, words);
          if (key) assert.ok(words.includes('6'), words);
        }
      }
    }
  }
});

test('asking and a knock that got through are kept apart, and end together', () => {
  const kept = new Map<string, string>();
  const before = (globalThis as { localStorage?: unknown }).localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) },
  });
  try {
    const me = `0x${'aa'.repeat(20)}`;
    const [a, b, door, other] = ['1a', '2b', '3c', '4d'].map((x) => `0x${x.repeat(32)}`);
    noteAskedToJoin(me, a, true);
    assert.equal(hasAskedToJoin(me, a), true);
    assert.equal(hasKnocked(me, a, door), false);
    noteKnocked(me, a, door);
    noteKnocked(me, b, door);
    assert.equal(hasKnocked(me, a, door), true);
    // Another member's door was not knocked at.
    assert.equal(hasKnocked(me, a, other), false);
    noteAskedToJoin(me, a, false);
    assert.equal(hasAskedToJoin(me, a), false);
    assert.equal(hasKnocked(me, a, door), false);
    assert.equal(hasKnocked(me, b, door), true);

    const invite: Invite = { server: 'https://node7.example.org', agent: me, contract: a, name: 'A', by: '', door, edition: 2, key: KEY };
    rememberInvite(invite);
    forgetInviteTo(b);
    assert.deepEqual(pendingInvite(), invite);
    forgetInviteTo(a);
    assert.equal(pendingInvite(), null);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: before });
  }
});
