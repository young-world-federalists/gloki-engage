import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBlank, plainName, withoutTurns } from './plainText.ts';

test('characters that turn text around are left out, and nothing else', () => {
  assert.equal(withoutTurns('Ada\u202Egnp.exe\u2066!'), 'Adagnp.exe!');
  for (const text of ['Zoë Müller', 'محمد', 'שלום', '👩‍👩‍👧', 'a\nb']) assert.equal(withoutTurns(text), text);
});

test('a text that shows nothing is blank', () => {
  for (const text of ['', ' \n', '\u200B\u200D', '\u3164', '\u2800', '\u202E', '\uFE0F']) assert.ok(isBlank(text), JSON.stringify(text));
  for (const text of ['a', '.', '👍🏽', '❤️', '\u200Fשלום']) assert.ok(!isBlank(text), text);
});

test('a name is one line, ends, and is empty where nothing shows', () => {
  assert.equal(plainName(' Ada\u202E \n\t0x99 Ben\u2028x '), 'Ada 0x99 Ben x');
  assert.equal(plainName('\u3164\n'), '');
  assert.equal([...plainName('W'.repeat(500))].length, 61);
});
