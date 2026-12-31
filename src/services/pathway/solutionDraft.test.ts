import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPosted, keptWords, type KeptSolution } from './solutionDraft.ts';
import { OTHER_CHOICE, shortSolutionFields, signMetrics } from './solutionFields.ts';

const older: KeptSolution = {
  causeId: '7', text: ' Mend the pump\nand the road ', steps: ['Ana buys the part', '', ''], signs: ['now: open wells', ''],
  sources: [{ url: 'example.org/a', label: 'Report' }], otherReason: '', count: '', now: '',
};
const olderPosted = {
  text: 'Mend the pump\nand the road', causeId: '7', commitments: ['Ana buys the part'], metrics: signMetrics(['now: open wells', '']),
  sources: [{ url: 'https://example.org/a', label: 'Report' }],
};
const short: KeptSolution = {
  causeId: OTHER_CHOICE, text: 'Mend the pump', steps: ['Ana buys the part', '', ''], signs: ['', ''], sources: [{ url: '' }],
  otherReason: 'The road floods', count: 'now: open wells', now: '3 of 14',
};
const shortPosted = {
  ...shortSolutionFields({ text: short.text, hasCauses: true, causeId: OTHER_CHOICE, otherReason: 'The road floods', steps: short.steps!, count: short.count!, now: short.now! }),
  sources: [],
};

test('a draft that was posted is known, on an older issue and on a short one', () => {
  assert.equal(isPosted(older, olderPosted), true);
  assert.equal(isPosted(short, shortPosted), true);
  // The issue had no causes to choose from.
  assert.equal(isPosted({ ...short, causeId: '' }, shortPosted), true);
});

test('a draft with a word the posted one lacks is not dropped', () => {
  const changed: Partial<KeptSolution>[] = [
    { text: 'Mend the pump' }, { causeId: '8' }, { steps: ['Ana buys the part', 'Ben fits it'] }, { signs: ['Cleaner air'] },
    { sources: [] }, { sources: [{ url: 'not a link' }] }, { now: '3' }, { count: 'Wells' },
  ];
  for (const patch of changed) assert.equal(isPosted({ ...older, ...patch }, olderPosted), false, JSON.stringify(patch));
  assert.equal(isPosted({ ...short, otherReason: 'Another reason' }, shortPosted), false);
  assert.equal(isPosted({ ...older, text: ' ' }, { text: '' }), false);
});

test('everything typed is there to copy, whatever the form', () => {
  assert.equal(keptWords(older), 'Mend the pump\nand the road\nAna buys the part\nnow: open wells\nexample.org/a\nReport');
  assert.equal(keptWords(short), 'Mend the pump\nThe road floods\nAna buys the part\nnow: open wells\n3 of 14');
  // A draft kept by an older build.
  assert.equal(keptWords({ text: 'Mend the pump' }), 'Mend the pump');
});
