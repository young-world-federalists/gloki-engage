import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COUNT_MAX, NOW_MAX, OTHER_CHOICE, OTHER_REASON_MAX, otherCauseId, sameCause, shortSolutionFields,
  shortSolutionGaps, signMetrics, solutionAnswer, solutionCount, type ShortGap, type ShortSolutionInput,
} from './solutionFields.ts';

const full: ShortSolutionInput = {
  text: 'Mend the pump', hasCauses: true, causeId: '7', otherReason: '',
  steps: ['Ana buys the part', '', ''], count: 'Working pumps', now: '3 of 14',
};
const other: ShortSolutionInput = { ...full, causeId: OTHER_CHOICE, otherReason: 'The road floods' };

test('a full form has no gaps', () => {
  assert.deepEqual(shortSolutionGaps(full), []);
  assert.deepEqual(shortSolutionGaps(other), []);
  assert.deepEqual(shortSolutionGaps({ ...other, hasCauses: false, causeId: '' }), []);
});

test('each gap alone; spaces are blank', () => {
  const alone: [ShortSolutionInput, ShortGap][] = [
    [{ ...full, text: '  ' }, 'text'],
    [{ ...full, causeId: ' ' }, 'cause'],
    [{ ...other, otherReason: ' ' }, 'reason'],
    [{ ...full, steps: ['', '  '] }, 'steps'],
    [{ ...full, steps: [] }, 'steps'],
    [{ ...full, count: ' ' }, 'count'],
    [{ ...full, now: ' ' }, 'now'],
  ];
  for (const [input, gap] of alone) assert.deepEqual(shortSolutionGaps(input), [gap]);
});

test('all gaps together, in the order the form asks', () => {
  const empty: ShortSolutionInput = { text: '', hasCauses: true, causeId: '', otherReason: '', steps: ['', ''], count: '', now: '' };
  assert.deepEqual(shortSolutionGaps(empty), ['text', 'cause', 'steps', 'count', 'now']);
  assert.deepEqual(shortSolutionGaps({ ...empty, causeId: OTHER_CHOICE }), ['text', 'reason', 'steps', 'count', 'now']);
  assert.deepEqual(shortSolutionGaps({ ...empty, hasCauses: false }), ['text', 'reason', 'steps', 'count', 'now']);
});

test('without causes a kept cause id is ignored', () => {
  const input = { ...full, hasCauses: false };
  assert.deepEqual(shortSolutionGaps(input), ['reason']);
  assert.equal(shortSolutionFields({ ...input, otherReason: 'The road floods' }).causeId, 'other:The road floods');
});

test('what is stored reads back the same', () => {
  const stored = shortSolutionFields({ ...full, text: ' Mend the pump ', steps: [' Ana buys the part ', ' ', 'Ben fits it'], count: ' Working pumps ', now: ' 3 of 14 ' });
  assert.equal(stored.text, 'Mend the pump');
  assert.deepEqual(stored.commitments, ['Ana buys the part', 'Ben fits it']);
  assert.deepEqual(solutionAnswer(stored.causeId), { kind: 'cause', causeId: '7' });
  assert.deepEqual(solutionCount(stored.metrics), { count: 'Working pumps', now: '3 of 14', more: [] });
  assert.deepEqual(solutionAnswer(shortSolutionFields(other).causeId), { kind: 'other', reason: 'The road floods' });
  // A reason left in the box after choosing a cause is not stored.
  assert.equal(shortSolutionFields({ ...full, otherReason: 'left over' }).causeId, '7');
});

test('a reason of the full length survives', () => {
  const reason = 'r'.repeat(OTHER_REASON_MAX);
  assert.equal(reason.length, 140);
  assert.deepEqual(solutionAnswer(shortSolutionFields({ ...other, otherReason: reason }).causeId), { kind: 'other', reason });
});

test('the longest starting figure fits a stored sign', () => {
  const [, now] = shortSolutionFields({ ...full, now: 'n'.repeat(NOW_MAX) }).metrics;
  assert.ok(now.length <= COUNT_MAX);
});

test('a count typed as "now: …" stays a count', () => {
  const { metrics } = shortSolutionFields({ ...full, count: 'now: open wells', now: '3' });
  assert.deepEqual(solutionCount(metrics), { count: 'Now: open wells', now: '3', more: [] });
});

test('a five-step sign typed as "now: …" stays a sign', () => {
  const metrics = signMetrics([' now: fewer lorries at 8 am ', '', 'Cleaner air']);
  assert.deepEqual(solutionCount(metrics), { count: 'Now: fewer lorries at 8 am', now: '', more: ['Cleaner air'] });
});

test('only the same cause is the same cause', () => {
  assert.equal(OTHER_CHOICE, 'other:');
  assert.equal(solutionAnswer(OTHER_CHOICE).kind, 'none');
  assert.equal(sameCause('7', '7'), true);
  assert.equal(sameCause('7', '8'), false);
  assert.equal(sameCause('', ''), false);
  assert.equal(sameCause(undefined, null), false);
  assert.equal(sameCause(otherCauseId('Rain'), otherCauseId('Rain')), false);
  assert.equal(sameCause('7', otherCauseId('Rain')), false);
});
