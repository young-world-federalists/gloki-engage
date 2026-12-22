// The language the pilot build starts in (src/i18n/browserLocale.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startLocale } from '../../i18n/browserLocale.ts';

test('without a choice the pilot starts in the browser’s language where the app speaks it', () => {
  assert.equal(startLocale(null, ['fr-CD', 'fr', 'en']), 'fr');
  assert.equal(startLocale(null, ['sw-KE']), 'sw');
  assert.equal(startLocale(null, ['FR']), 'fr');
  assert.equal(startLocale(null, ['ln-CD', 'fr-CD']), 'fr');
  assert.equal(startLocale(null, ['en-GB', 'fr']), 'en');
  assert.equal(startLocale(null, ['it-IT', 'en-US']), 'en');
  // Not French or Swahili, only alike at the start.
  assert.equal(startLocale(null, ['fry-NL', 'swg']), 'en');
  assert.equal(startLocale(null, []), 'en');
});

test('a choice always wins, English included; anything else in its place is no choice', () => {
  assert.equal(startLocale('en', ['fr-FR']), 'en');
  assert.equal(startLocale('sw', ['fr-FR']), 'sw');
  assert.equal(startLocale('de', ['fr-FR']), 'fr');
});
