import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBlank, withoutTurns } from './plainText.ts';

test('characters that turn text around are left out, and nothing else', () => {
  assert.equal(withoutTurns('Ada\u202Egnp.exe\u2066!'), 'Adagnp.exe!');
  for (const text of ['Zoë Müller', 'محمد', 'שלום', '👩‍👩‍👧', 'a\nb']) assert.equal(withoutTurns(text), text);
});

test('a text that shows nothing is blank', () => {
  for (const text of ['', ' \n', '\u200B\u200D', '\u3164', '\u2800', '\u202E', '\uFE0F']) assert.ok(isBlank(text), JSON.stringify(text));
  for (const text of ['a', '.', '👍🏽', '❤️', '\u200Fשלום']) assert.ok(!isBlank(text), text);
});
