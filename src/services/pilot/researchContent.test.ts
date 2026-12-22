// The survey and consent texts as content: ids, languages, and the words the pilot does not use.
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { consentIsApproved, consentIsDraft, consentText, DRAFT_CONSENT_VERSION, formLink } from './consentText.ts';
import { SCALES, SURVEY_VERSION, surveyItems, type Phrase } from './survey.ts';
import fr from '../../i18n/pilot/fr.reflect.ts';
import sw from '../../i18n/pilot/sw.reflect.ts';
import frShared from '../../i18n/pilot/fr.shared.ts';
import swShared from '../../i18n/pilot/sw.shared.ts';

const after = surveyItems(SURVEY_VERSION, 'after-sending');
const later = surveyItems(SURVEY_VERSION, 'after-result');
const items = [...after, ...later];

test('twelve items after sending, five after the result, ids usable as column names', () => {
  // The consent text says these numbers in words.
  assert.deepEqual([after.length, later.length], [12, 5]);
  assert.equal(new Set(items.map((i) => i.id)).size, 17);
  for (const item of items) {
    assert.match(item.id, /^[a-z][a-z_]*$/);
    assert.ok(item.source);
    assert.equal(item.type !== 'scale', !!item.options);
    assert.equal(item.type === 'scale', !!item.scale);
    if (item.correct) assert.ok(item.options?.some((o) => o.value === item.correct));
  }
  assert.deepEqual(surveyItems('constructor', 'after-sending'), []);
});

test('a draft or unknown consent text never counts as approved', () => {
  for (const version of ['', 'draft-1', 'draft-2', 'toString', 'sdu-1']) {
    assert.equal(consentIsApproved(version), false);
    assert.equal(consentText(version).version, DRAFT_CONSENT_VERSION);
    assert.equal(consentText(version).status, 'draft');
  }
  assert.deepEqual(consentText('').choices.map((c) => c.id), ['ballots', 'survey']);
  assert.ok(consentIsDraft('draft-1') && consentIsDraft('draft-2') && !consentIsDraft('sdu-1'));
});

test('the form gets the record only at a plain https address, and names its host', () => {
  assert.equal(formLink(null, 'X'), null);
  for (const address of ['http://form.example', 'https://a:b@form.example', 'form.example', 'javascript:alert(1)']) {
    assert.equal(formLink({ address, prefill: 'r' }, 'X'), null);
  }
  assert.deepEqual(formLink({ address: 'https://form.example/s/1?lang=en', prefill: 'record' }, 'GLOKI-RECORD.2.a_b-c.00'),
    { href: 'https://form.example/s/1?lang=en&record=GLOKI-RECORD.2.a_b-c.00', host: 'form.example', filled: true });
  assert.deepEqual(formLink({ address: 'https://form.example/s/1', prefill: null }, 'X'), { href: 'https://form.example/s/1', host: 'form.example', filled: false });
});

test('the ends of the agreement scales are the same words everywhere, in every language', () => {
  for (const words of [fr, sw]) {
    const low = new Set([SCALES.agree5[0], SCALES.agree7[0]].map((p) => words[p.textKey]));
    const high = new Set([SCALES.agree5[4], SCALES.agree7[6]].map((p) => words[p.textKey]));
    assert.deepEqual([low.size, high.size], [1, 1]);
  }
  assert.deepEqual([sw['pilot.reflect.scale.1'], sw['pilot.reflect.scale.5']], [swShared['pilot.shared.scale.low'], swShared['pilot.shared.scale.high']]);
  assert.deepEqual([fr['pilot.reflect.scale.1'], fr['pilot.reflect.scale.5']], [frShared['pilot.shared.scale.low'], frShared['pilot.shared.scale.high']]);
});

test('French keeps a question mark and a colon with the word before', () => {
  for (const [key, text] of Object.entries(fr)) assert.doesNotMatch(text, / [?:;»]|« |[^\u00a0]\?/, key);
});

test('no word or dash the pilot avoids, in any language', () => {
  const text = consentText('');
  const phrases: Phrase[] = [
    ...Object.values(SCALES).flat(), ...items, ...items.flatMap((i) => i.options ?? []), text.ageLine, text.question, text.warning,
    ...text.sections.flatMap((s) => [s.heading, ...s.paragraphs]), ...text.choices.flatMap((c) => [c.label, c.detail]),
  ];
  const texts = [...phrases.map((p) => p.text), ...items.map((i) => i.source ?? ''), ...Object.values(fr), ...Object.values(sw)];
  const avoided = /\b(mandate?s?|DAO|blockchain|secure|anonym\w*|verified humans|first|GDPR|sécurisé\w*|premi(er|ère))\b|[–—]| - /i;
  for (const t of texts) assert.doesNotMatch(t, avoided);
  for (const p of phrases) assert.ok(fr[p.textKey] && sw[p.textKey], p.textKey);
});
