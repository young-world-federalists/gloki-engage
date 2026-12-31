// Saving an edit of an issue's text that someone else changed meanwhile (create-9, seam-4).
//   node --test src/services/pathway/problemMerge.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeProblem, takeFields } from './problemMerge.ts';

const base = { title: 'Broken well', text: 'It is dry', sources: ['https://a.org/'], countries: ['KE', 'TZ'] };

test('what the person did not touch is kept as it is now', () => {
  const mine = { ...base, title: 'The well is broken' };
  const now = { ...base, text: 'A better text', sources: ['https://b.org/'], countries: ['UG'] };
  assert.deepEqual(mergeProblem(base, mine, now), { form: { ...now, title: 'The well is broken' }, clashes: [] });
});

test('a field both changed is a clash, and keeps the person\'s words until they choose', () => {
  const mine = { ...base, text: 'Mine' };
  const now = { ...base, text: 'Theirs', title: 'New title' };
  const merged = mergeProblem(base, mine, now);
  assert.deepEqual(merged, { form: { ...now, text: 'Mine' }, clashes: ['text'] });
  // Saved again, on the text as it is now: no clash, the person's words go.
  assert.deepEqual(mergeProblem(now, merged.form, now), { form: merged.form, clashes: [] });
  assert.deepEqual(takeFields(merged.form, now, merged.clashes), now);
});

test('the same change twice, or only spaces and order, is no clash', () => {
  const now = { ...base, text: 'Same words' };
  assert.deepEqual(mergeProblem(base, { ...base, text: ' Same words ' }, now).clashes, []);
  assert.deepEqual(mergeProblem(base, { ...base, countries: ['TZ', 'KE'] }, { ...base, countries: ['UG'] }), {
    form: { ...base, countries: ['UG'] }, clashes: [],
  });
});

test('a field left empty on one side is still compared', () => {
  const mine = { ...base, sources: [''] };
  assert.deepEqual(mergeProblem(base, mine, base), { form: mine, clashes: [] });
  assert.deepEqual(mergeProblem(base, mine, { ...base, sources: ['https://c.org/'] }).clashes, ['sources']);
});
