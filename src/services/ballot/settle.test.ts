import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settleWithGrace } from './settle.ts';

const after = <T>(ms: number, value: T): Promise<T> => new Promise((r) => setTimeout(() => r(value), ms));
const never = new Promise<boolean>(() => {});

test('every answer in: resolves at once with each answer', async () => {
  assert.deepEqual(await settleWithGrace([Promise.resolve(true), Promise.resolve(false)], 1, 10_000), [true, false]);
});

test('no answers: resolves with none', async () => {
  assert.deepEqual(await settleWithGrace([], 1, 10_000), []);
});

test('one yes and a box that never answers: stops waiting after the grace, the silent box counts as no', async () => {
  const started = Date.now();
  assert.deepEqual(await settleWithGrace([Promise.resolve(true), never], 1, 50), [true, false]);
  const took = Date.now() - started;
  assert.ok(took >= 45 && took < 1_000, `took ${took} ms`);
});

test('a late yes within the grace is counted', async () => {
  assert.deepEqual(await settleWithGrace([Promise.resolve(true), after(20, true)], 1, 500), [true, true]);
});

test('a no does not start the grace: it waits for a yes, however long', async () => {
  assert.deepEqual(await settleWithGrace([Promise.resolve(false), after(80, true)], 1, 10), [false, true]);
});

test('a rejected answer counts as no', async () => {
  assert.deepEqual(await settleWithGrace([Promise.reject(new Error('down')), Promise.resolve(true)], 1, 500), [false, true]);
});

test('with enough = every box, it waits for every answer', async () => {
  assert.deepEqual(await settleWithGrace([Promise.resolve(true), after(60, true)], 2, 1), [true, true]);
});
