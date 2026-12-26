// The next pledge update's day, as home reads it (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SeenStorage } from './lastSeen.ts';
import { keepPledgeDue, readPledgeDues } from './pledgeDue.ts';

function memory(): SeenStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

const entry = (issueId: string, due: string | null) => ({ issueId, communityId: 'c', due });

test('a day is kept, replaced and removed', () => {
  const store = memory();
  keepPledgeDue('real.0xa', entry('i', '2027-03-01'), store);
  assert.deepEqual(readPledgeDues('real.0xa', store), [entry('i', '2027-03-01')]);
  keepPledgeDue('real.0xa', entry('i', '2027-06-01'), store);
  assert.deepEqual(readPledgeDues('real.0xa', store), [entry('i', '2027-06-01')]);
  keepPledgeDue('real.0xa', entry('i', null), store);
  assert.deepEqual(readPledgeDues('real.0xa', store), []);
});

test('the soonest comes first, and at most 50 are kept', () => {
  const store = memory();
  keepPledgeDue('real.0xa', entry('late', '2028-01-01'), store);
  keepPledgeDue('real.0xa', entry('soon', '2027-01-01'), store);
  assert.deepEqual(readPledgeDues('real.0xa', store).map((e) => e.issueId), ['soon', 'late']);
  for (let n = 0; n < 60; n++) keepPledgeDue('real.0xa', entry(`i${n}`, '2027-02-01'), store);
  const kept = readPledgeDues('real.0xa', store);
  assert.equal(kept.length, 50);
  assert.equal(kept[0].issueId, 'soon');
  assert.ok(!kept.some((e) => e.issueId === 'late'));
});

test('each person on each data layer has a list of their own', () => {
  const store = memory();
  keepPledgeDue('real.0xa', entry('i', '2027-03-01'), store);
  assert.deepEqual(readPledgeDues('real.0xb', store), []);
  assert.deepEqual(readPledgeDues('demo.0xa', store), []);
  keepPledgeDue('', entry('i', '2027-03-01'), store);
  assert.deepEqual(readPledgeDues('', store), []);
});

test('broken storage reads as empty, and a full one is quiet', () => {
  const store = memory();
  store.setItem('gloki.pledgeDue.real.0xa', '{not json');
  assert.deepEqual(readPledgeDues('real.0xa', store), []);
  store.setItem('gloki.pledgeDue.real.0xa', JSON.stringify([null, { issueId: 'x', communityId: 'c', due: 'soon' }, entry('i', '2027-03-01')]));
  assert.deepEqual(readPledgeDues('real.0xa', store), [entry('i', '2027-03-01')]);
  const full: SeenStorage = { getItem: () => null, setItem: () => { throw new Error('full'); } };
  assert.doesNotThrow(() => keepPledgeDue('real.0xa', entry('i', '2027-03-01'), full));
  assert.deepEqual(readPledgeDues('real.0xa', null), []);
});
