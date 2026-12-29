import { test } from 'node:test';
import assert from 'node:assert/strict';
import { interpolate, translatePlural } from './plural.ts';
import type { Dictionary, Locale, PluralForms } from './types.ts';
import frShared from './pathway/fr.shared.ts';
import swShared from './pathway/sw.shared.ts';
import fr from './fr.ts';
import sw from './sw.ts';

const EN: PluralForms = { one: '{n} vote', other: '{n} votes' };
const EN_ZERO: PluralForms = { ...EN, zero: 'No votes yet' };
const FR: Dictionary = { 'k.one': '{n} voix (une)', 'k.other': '{n} voix (autres)' };
const SW: Dictionary = { 'k.one': 'kura {n}', 'k.other': 'kura {n} (nyingi)' };

const say = (dict: Dictionary, locale: Locale, n: number, en = EN) => translatePlural(dict, locale, 'k', n, en);

test('French counts 0 and 1 as one', () => {
  assert.equal(say(FR, 'fr', 0), '0 voix (une)');
  assert.equal(say(FR, 'fr', 1), '1 voix (une)');
  assert.equal(say(FR, 'fr', 2), '2 voix (autres)');
});

test('English counts 0 as other', () => {
  assert.equal(say({}, 'en', 0), '0 votes');
  assert.equal(say({}, 'en', 1), '1 vote');
  assert.equal(say({}, 'en', 5), '5 votes');
});

test('Swahili counts 0 as other', () => {
  assert.equal(say(SW, 'sw', 0), 'kura 0 (nyingi)');
  assert.equal(say(SW, 'sw', 1), 'kura 1');
});

test('the zero form is for 0 only, and comes first', () => {
  assert.equal(say({}, 'en', 0, EN_ZERO), 'No votes yet');
  assert.equal(say({}, 'en', 2, EN_ZERO), '2 votes');
  assert.equal(say({ ...FR, 'k.zero': 'Aucune voix' }, 'fr', 0), 'Aucune voix');
  assert.equal(say({ ...FR, 'k.zero': 'Aucune voix' }, 'fr', 1), '1 voix (une)');
});

test('a language without a zero form does not borrow the English one', () => {
  assert.equal(say(FR, 'fr', 0, EN_ZERO), '0 voix (une)');
});

test('a missing form falls back to other, then many', () => {
  assert.equal(say({ 'k.other': 'autres {n}' }, 'fr', 1), 'autres 1');
  assert.equal(say({ 'k.many': 'beaucoup {n}' }, 'fr', 1), 'beaucoup 1');
  assert.equal(say({ 'k.many': 'beaucoup {n}' }, 'fr', 7), 'beaucoup 7');
});

test('a French million reads as other', () => {
  assert.equal(say(FR, 'fr', 1_000_000), '1000000 voix (autres)');
});

test('a missing translation gives English by English rules', () => {
  assert.equal(say({}, 'fr', 0), '0 votes');
  assert.equal(say({}, 'fr', 1), '1 vote');
  assert.equal(say({}, 'sw', 0, EN_ZERO), 'No votes yet');
});

test('other vars are filled, and vars.n replaces the number shown', () => {
  const forms = { one: '{name}: {n} vote', other: '{name}: {n} votes' };
  assert.equal(translatePlural({}, 'en', 'k', 2, forms, { name: 'Amina' }), 'Amina: 2 votes');
  assert.equal(translatePlural({}, 'en', 'k', 1200, forms, { name: 'Amina', n: '1,200' }), 'Amina: 1,200 votes');
});

test('an unknown token stays visible', () => {
  assert.equal(interpolate('{a} and {b}', { a: 'x' }), 'x and {b}');
});

test('the shared "and others" lines', () => {
  const forms = { one: '{names} and 1 other', other: '{names} and {n} others' };
  const others = (dict: Dictionary, locale: Locale, n: number) =>
    translatePlural(dict, locale, 'pathway.shared.andOthers', n, forms, { names: 'A, B' });
  assert.equal(others(frShared, 'fr', 1), 'A, B et 1 autre');
  assert.equal(others(frShared, 'fr', 3), 'A, B et 3 autres');
  assert.equal(others(swShared, 'sw', 1), 'A, B na mwingine 1');
  assert.equal(others(swShared, 'sw', 3), 'A, B na wengine 3');
  assert.equal(others({}, 'en', 2), 'A, B and 2 others');
});

test('the zero form gets the vars too', () => {
  const dict = { 'k.zero': '{name}: {n}', 'k.other': 'x' };
  assert.equal(translatePlural(dict, 'sw', 'k', 0, EN, { name: 'Amina' }), 'Amina: 0');
});

test('the counts on the community list, at 0, 1 and 2', () => {
  const say3 = (dict: Dictionary, locale: Locale, key: string) =>
    [0, 1, 2].map((n) => translatePlural(dict, locale, key, n, EN));
  assert.deepEqual(say3(fr, 'fr', 'communities.mandates'), ['0 mandat', '1 mandat', '2 mandats']);
  assert.deepEqual(say3(fr, 'fr', 'community.members'), ['0 membre', '1 membre', '2 membres']);
  assert.deepEqual(say3(fr, 'fr', 'communities.unresolved').slice(1), ['1 non chargé', '2 non chargés']);
  assert.deepEqual(say3(sw, 'sw', 'communities.mandates'), ['Maagizo 0', 'Agizo 1', 'Maagizo 2']);
  assert.deepEqual(say3(sw, 'sw', 'community.members'), ['Wanachama 0', 'Mwanachama 1', 'Wanachama 2']);
  assert.deepEqual(say3(sw, 'sw', 'communities.unresolved').slice(1), ['1 halijapakia', '2 hayajapakia']);
});
