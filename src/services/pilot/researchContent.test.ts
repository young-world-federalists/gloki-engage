// The survey and consent texts as content: ids, languages, and the words the pilot does not use.
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentIsApproved, consentText, DRAFT_CONSENT_VERSION } from './consentText.ts';
import { SCALE5, SURVEY_VERSION, surveyItems, type Phrase } from './survey.ts';
import fr from '../../i18n/pilot/fr.reflect.ts';
import sw from '../../i18n/pilot/sw.reflect.ts';

const after = surveyItems(SURVEY_VERSION, 'after-sending');
const later = surveyItems(SURVEY_VERSION, 'after-result');
const items = [...after, ...later];

test('eight items after sending, two after the result, ids usable as column names', () => {
  assert.deepEqual([after.length, later.length], [8, 2]);
  assert.equal(new Set(items.map((i) => i.id)).size, 10);
  for (const item of items) {
    assert.match(item.id, /^[a-z][a-z_]*$/);
    assert.ok(item.source);
    assert.equal(item.type === 'choice', !!item.options);
  }
  assert.deepEqual(surveyItems('constructor', 'after-sending'), []);
});

test('a draft or unknown consent text never counts as approved', () => {
  for (const version of ['', 'draft-1', 'toString', 'sdu-1']) {
    assert.equal(consentIsApproved(version), false);
    assert.equal(consentText(version).version, DRAFT_CONSENT_VERSION);
    assert.equal(consentText(version).status, 'draft');
  }
  assert.deepEqual(consentText('').choices.map((c) => c.id), ['ballots', 'survey', 'interview']);
});

test('no word or dash the pilot avoids, in any language', () => {
  const text = consentText('');
  const phrases: Phrase[] = [
    ...SCALE5, ...items, ...items.flatMap((i) => i.options ?? []), text.ageLine,
    ...text.sections.flatMap((s) => [s.heading, ...s.paragraphs]), ...text.choices.flatMap((c) => [c.label, c.detail]),
  ];
  const texts = [...phrases.map((p) => p.text), ...items.map((i) => i.source ?? ''), ...Object.values(fr), ...Object.values(sw)];
  const avoided = /\b(mandate?s?|DAO|blockchain|secure|anonym\w*|verified humans|first|GDPR|sécurisé\w*|premi(er|ère))\b|[–—]| - /i;
  for (const t of texts) assert.doesNotMatch(t, avoided);
  for (const p of phrases) assert.ok(fr[p.textKey] && sw[p.textKey], p.textKey);
});
