import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TFunction } from '../../i18n';
import { causeLineText } from './causeLineText.ts';

/** Says the key and the filled-in English, so a test sees both. */
const t = ((key: string, fallback: string, vars: Record<string, string> = {}) =>
  `${key} | ${fallback.replace(/\{(\w+)\}/g, (_, name: string) => vars[name])}`) as unknown as TFunction;

test('no cause', () => {
  const said = 'causes.beforeRank | No cause named';
  assert.equal(causeLineText(t, {}), said);
  assert.equal(causeLineText(t, { causeId: '' }), said);
  assert.equal(causeLineText(t, { causeId: 'other: ' }), said);
});

test('something else, whether or not the causes have loaded', () => {
  const said = 'council.s.answersOther | Answers something else: The road floods';
  assert.equal(causeLineText(t, { causeId: 'other:The road floods' }), said);
  assert.equal(causeLineText(t, { causeId: 'other:The road floods', causesLoaded: false }), said);
});

test('a cause with its text', () => {
  assert.equal(causeLineText(t, { causeId: '3', causeText: 'No pump' }), 'pathway.causes.answers | Answers: No pump');
});

test('a cause that is gone', () => {
  assert.equal(causeLineText(t, { causeId: '3' }), 'pathway.causes.answersDeleted | Answers a cause its writer deleted.');
});

test('a cause not known yet says nothing', () => {
  assert.equal(causeLineText(t, { causeId: '3', causesLoaded: false }), null);
});
