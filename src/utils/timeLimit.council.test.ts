// The time a sign-in waits for a silent node. Run: npm run test:council
import test from 'node:test';
import assert from 'node:assert/strict';
import { withTimeLimit } from './timeLimit.ts';

test('an answer or a refusal in time passes through', async () => {
  assert.equal(await withTimeLimit(Promise.resolve(7), 50), 7);
  await assert.rejects(withTimeLimit(Promise.reject(new Error('no')), 50), /^Error: no$/);
});

test('no answer ends in an error the sign-in page reads as a node out of reach', async () => {
  await assert.rejects(withTimeLimit(new Promise(() => {}), 10), /timed out/);
});

test('an answer after the limit goes to `late` alone', async () => {
  const late: number[] = [];
  const slow = new Promise<number>((resolve) => setTimeout(() => resolve(7), 30));
  await assert.rejects(withTimeLimit(slow, 5, (value) => late.push(value)), /timed out/);
  assert.equal(late.length, 0);
  await slow;
  await Promise.resolve();
  assert.deepEqual(late, [7]);
  await withTimeLimit(Promise.resolve(8), 50, (value) => late.push(value));
  assert.deepEqual(late, [7]);
});
