import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCE_URL_MAX, checkSources, normalizeSources, sourceProblem, webAddress } from './sources.ts';

test('a web address with or without its scheme is kept and gets https', () => {
  assert.deepEqual(checkSources([
    { url: 'www.unicef.org/report' }, { url: ' http://who.int/a ', label: ' Figures ' }, { url: 'example.org:8080/x' }, { url: '' },
  ]), {
    sources: [{ url: 'https://www.unicef.org/report' }, { url: 'http://who.int/a', label: 'Figures' }, { url: 'https://example.org:8080/x' }],
    bad: [],
  });
  assert.equal(webAddress('https://medium.com/@amina/post'), 'https://medium.com/@amina/post');
  assert.match(webAddress('elimu-bölge.org') ?? '', /^https:\/\/xn--[a-z0-9-]+\.org\/$/);
  assert.equal(webAddress('http://192.168.1.4/a'), 'http://192.168.1.4/a');
});

test('words, an email address and a number are named, never a link', () => {
  for (const typed of [
    'Ministry of Water report 2024', 'https://ministry%20of%20water/', 'https://ministry%20of.water/', 'report',
    'amina@who.int', 'https://amina@who.int/', 'mailto:amina@who.int', '1.5', '2024', '3.14.15', '1.0.0.5', 'http://1.5',
    'javascript:alert(1)', 'www.who.int,', 'a..org',
  ]) {
    assert.equal(webAddress(typed), null, typed);
    assert.equal(sourceProblem(typed), 'notAddress', typed);
  }
});

test('one wrong row stops the whole post, and says which', () => {
  const checked = checkSources([{ url: 'who.int' }, { url: 'nope' }, { url: '', label: 'Ministry figures' }]);
  assert.deepEqual(checked, { sources: [], bad: [1, 2] });
  assert.equal(sourceProblem('', 'Ministry figures'), 'noLink');
  assert.equal(sourceProblem(' ', ' '), null);
});

test('a link that is too long is named, never cut', () => {
  const link = (n: number) => 'https://example.org/'.padEnd(n, 'a');
  assert.equal(checkSources([{ url: link(SOURCE_URL_MAX) }]).sources[0].url.length, SOURCE_URL_MAX);
  assert.equal(sourceProblem(link(SOURCE_URL_MAX + 1)), 'tooLong');
});

test('stored links read as before', () => {
  assert.deepEqual(normalizeSources(['https://who.int/', { url: 'https://a.org/', label: 'A' }, 'words', 4, null]),
    [{ url: 'https://who.int/' }, { url: 'https://a.org/', label: 'A' }]);
});
