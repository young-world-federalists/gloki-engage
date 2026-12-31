import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readOrder } from './readOrder.ts';

test('an older read that lands last is left out', () => {
  const reads = readOrder();
  const older = reads.start();
  const newer = reads.start();
  assert.equal(reads.lands(newer), true);
  assert.equal(reads.lands(older), false);
});

test('reads that land in order all show, so a busy list keeps updating', () => {
  const reads = readOrder();
  const first = reads.start();
  const second = reads.start();
  assert.equal(reads.lands(first), true);
  assert.equal(reads.lands(second), true);
  assert.equal(reads.lands(reads.start()), true);
});

test('a later read that fails does not stop the older answer', () => {
  const reads = readOrder();
  const older = reads.start();
  reads.start();
  assert.equal(reads.lands(older), true);
});
