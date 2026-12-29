// What a secret vote's page says after a try to vote, in every state, and its
// counted sentences and times in the three languages.   npm run test:council
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed } from '../../../../services/pilot/real/stubbed.testSupport.ts';
import { translatePlural } from '../../../../i18n/plural.ts';
import type { Dictionary, Locale } from '../../../../i18n/types.ts';
import fr from '../../../../i18n/fr.ts';
import sw from '../../../../i18n/sw.ts';
import frVote from '../../../../i18n/pathway/fr.vote.ts';
import swVote from '../../../../i18n/pathway/sw.vote.ts';

const N = await loadStubbed<typeof import('./castNote')>('./castNote.ts', import.meta.url, {
  '/contracts/secretBallot': { BOXES_DIFFER: 'differs', BOXES_UNCHECKED: 'unchecked', SCOPE_REPEATED: 'repeats' },
});

test('the close, a reason that has a name, and everything else (H4-14)', () => {
  assert.equal(N.noteOfError(Object.assign(new Error('this poll is closed'), { code: 'poll-closed' }), false), 'closed');
  assert.equal(N.noteOfError(Object.assign(new Error(), { name: 'unchecked' }), false), 'unchecked');
  assert.equal(N.noteOfError(new Error(), false), 'failed');
  assert.equal(N.noteOfError(new Error(), true), 'unsent');
});

test('a ballot this browser had already made with other hearts is said to be that (H4-4)', () => {
  assert.equal(N.noteOfOutcome('sent', [3, 0], [0, 3], false), 'earlier');
  assert.equal(N.noteOfOutcome('sent', [3, 0], [3, 0], false), false);
  // Sent again from the notice: the ballot form is not on screen, so its hearts say nothing.
  assert.equal(N.noteOfOutcome('sent', [3, 0], [0, 0], true), false);
  assert.equal(N.noteOfOutcome('failed', [3, 0], [3, 0], false), 'unsent');
});

test('no "send it again" once the vote has closed, or the ballot is on the record (H4-14)', () => {
  assert.equal(N.noteStands('unsent', 'open', false), true);
  assert.equal(N.noteStands('unsent', 'open', true), false);
  assert.equal(N.noteStands('unsent', 'closed', false), false);
  assert.equal(N.noteStands('closed', 'closed', false), true);
});

test('boxes that say voting has closed: said as that, until the page has the vote as closed itself', () => {
  assert.equal(N.noteOfOutcome('closed', [3, 0], [3, 0], false), 'tooLate');
  assert.equal(N.noteOfOutcome('closed', [3, 0], [0, 0], true), 'tooLate');
  assert.equal(N.noteStands('tooLate', 'open', false), true);
  assert.equal(N.noteStands('tooLate', 'open', true), false);
  assert.equal(N.noteStands('tooLate', 'closed', false), false);
  for (const dict of [fr, sw]) assert.ok(dict['mechanisms.secret.castClosed']);
});

test('a count of one reads as one, in French and Swahili (S2-1)', () => {
  const dicts: [Locale, Dictionary][] = [['fr', { ...fr, ...frVote }], ['sw', { ...sw, ...swVote }]];
  const keys = ['mechanisms.secret.strangersTitle', 'mechanisms.secret.spoiled', 'mechanisms.secret.resultsBody', 'mechanisms.secret.countingBody', 'mechanisms.secret.waitingForBoxes', 'pathway.vote.thinShort'];
  for (const [locale, dict] of dicts) for (const key of keys) {
    const say = (n: number) => translatePlural(dict, locale, key, n, { one: 'ENGLISH', other: 'ENGLISH' }, { done: 'N', counted: 'N', n: 'N' });
    assert.ok(!say(1).includes('ENGLISH') && !say(2).includes('ENGLISH'), `${locale} ${key}`);
    assert.notEqual(say(1), say(2), `${locale} ${key}`);
  }
});

test('two ballot boxes are not spoken of as one (W3)', () => {
  const source = readFileSync(new URL('./QVFlow.tsx', import.meta.url), 'utf8');
  assert.match(source, /tn\('mechanisms\.secret\.waitingForBoxes'/);
  for (const dict of [fr, sw]) assert.equal(dict['mechanisms.secret.waitingForBoxes'], undefined);
});

test('nothing says any more that sending again skips the sealing (H4-7, H9-3, S2-4)', () => {
  for (const dict of [fr, sw]) assert.equal(dict['mechanisms.secret.againDirect'], undefined);
});
