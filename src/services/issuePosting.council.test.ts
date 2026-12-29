// An issue being posted while its form is left and opened again (create-2).
//   node --test src/services/issuePosting.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachForm, isPosting, startPosting, watchPostings } from './issuePosting.ts';

const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test('a form opened again while its issue is posted cannot post it twice, and gets the end', async () => {
  const ends: string[] = [];
  let runs = 0;
  let finish: (end: string) => void = () => {};
  const work = () => { runs += 1; return new Promise<string>((resolve) => { finish = resolve; }); };
  const leave = attachForm<string>('a', (end) => ends.push(`first form: ${end}`));
  assert.equal(startPosting('a', work, (end) => ends.push(`away: ${end}`)), true);
  leave();
  assert.equal(isPosting('a'), true);
  assert.equal(isPosting('b'), false);
  const leaveAgain = attachForm<string>('a', (end) => ends.push(`second form: ${end}`));
  assert.equal(startPosting('a', work, () => {}), false);
  finish('posted');
  await settled();
  assert.equal(runs, 1);
  assert.deepEqual(ends, ['second form: posted']);
  assert.equal(isPosting('a'), false);
  leaveAgain();
});

test('with no form on screen the end is said away, and the form may post again', async () => {
  const ends: string[] = [];
  let told = 0;
  const stop = watchPostings(() => { told += 1; });
  attachForm<string>('a', () => ends.push('form'))();
  startPosting('a', async () => 'failed', (end) => ends.push(`away: ${end}`));
  await settled();
  assert.deepEqual(ends, ['away: failed']);
  assert.equal(told, 2);
  assert.equal(startPosting('a', async () => 'posted', () => {}), true);
  await settled();
  stop();
});
