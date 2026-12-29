// What this device remembers of the counts it has seen out (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countsSeen, noteCountSeen } from './countSeen.ts';
import type { SeenStorage } from './lastSeen.ts';

function memory(): SeenStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

test('an issue whose count was read is noted once, by its id alone, and the oldest notes go first', () => {
  const store = memory();
  assert.deepEqual(countsSeen(store), []);
  noteCountSeen('a', store);
  noteCountSeen('b', store);
  noteCountSeen('a', store);
  noteCountSeen('', store);
  assert.deepEqual([...store.items.values()], ['["a","b"]']);
  for (let i = 0; i < 299; i++) noteCountSeen(`n${i}`, store);
  assert.equal(countsSeen(store).length, 300);
  assert.equal(countsSeen(store)[0], 'b');
});

test('a broken note, a full storage and no storage stop nothing', () => {
  const store = memory();
  for (const bad of ['{not json', '{"a":1}', 'null']) {
    store.setItem('gloki.countSeen', bad);
    assert.deepEqual(countsSeen(store), []);
  }
  noteCountSeen('a', { getItem: () => null, setItem: () => { throw new Error('full'); } });
  noteCountSeen('a', null);
  assert.deepEqual(countsSeen(null), []);
});
