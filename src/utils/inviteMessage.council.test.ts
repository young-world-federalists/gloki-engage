import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteWords } from './inviteMessage.ts';
import { interpolate } from '../i18n/plural.ts';
import type { TFunction } from '../i18n';
import type { Dictionary } from '../i18n/types.ts';

// Read by address: TypeScript takes a file named `*.d.ts` for a declaration file and refuses to import it.
const strings = async (locale: string): Promise<Dictionary> =>
  ((await import(new URL(`../i18n/council/${locale}.d.ts`, import.meta.url).href)) as { default: Dictionary }).default;
const fr = await strings('fr');
const sw = await strings('sw');

const translator = (dict: Dictionary): TFunction => (key, en, vars) => interpolate(dict[key] ?? en ?? key, vars);
const EN = translator({});
const KEY = 'ab'.repeat(32);

test('a link with a key says who invites, that it is for one person, and for how long', () => {
  assert.equal(inviteWords(EN, { name: 'Kibera Youth', by: 'Amina', key: KEY }, 7),
    'Amina invites you to Kibera Youth on Gloki. Open the link and press Join. The link is for you alone and works for 7 days.');
  assert.equal(inviteWords(EN, { name: 'Kibera Youth', by: '', key: KEY }, 7),
    'You are invited to Kibera Youth on Gloki. Open the link and press Join. The link is for you alone and works for 7 days.');
  assert.equal(inviteWords(EN, { name: '', by: 'Amina', key: KEY }, 7),
    'Amina invites you to a community on Gloki. Open the link and press Join. The link is for you alone and works for 7 days.');
});

test('a link without a key promises nothing about one person or days', () => {
  assert.equal(inviteWords(EN, { name: 'Kibera Youth', by: 'Amina', key: '' }, 7), 'Join Kibera Youth on Gloki. Open this link and press Join:');
  assert.equal(inviteWords(EN, { name: '', by: '', key: '' }, 7), 'Join my community on Gloki. Open this link and press Join:');
});

test('the words are one line, whole in every language, and never hold the key', () => {
  for (const t of [EN, translator(fr), translator(sw)]) {
    for (const name of ['Kibera Youth', '']) {
      for (const by of ['Amina', '']) {
        for (const key of [KEY, '']) {
          const words = inviteWords(t, { name, by, key }, 7);
          assert.equal(/[\n{}]/.test(words), false, words);
          assert.equal(words.includes(KEY), false, words);
          if (key) assert.ok(words.includes('7'), words);
        }
      }
    }
  }
});
