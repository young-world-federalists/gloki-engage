import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catchUp, readLastSeen, writeLastSeen, type LastSeen, type SeenStorage } from './lastSeen.ts';

function memory(): SeenStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

const seen = (over: Partial<LastSeen> = {}): LastSeen => ({
  stage: 'discussion',
  causes: 2,
  solutions: null,
  mover: false,
  at: '2026-12-22T10:00:00.000Z',
  ...over,
});

test('a record is kept per issue and read back', () => {
  const store = memory();
  writeLastSeen('0xa', seen(), store);
  writeLastSeen('0xb', seen({ stage: 'vote' }), store);
  assert.deepEqual(readLastSeen('0xa', store), seen());
  assert.equal(readLastSeen('0xb', store)?.stage, 'vote');
  assert.equal(readLastSeen('0xc', store), null);
});

test('a damaged store or record reads as none', () => {
  const store = memory();
  store.setItem('gloki.lastSeen', '{not json');
  assert.equal(readLastSeen('0xa', store), null);
  store.setItem('gloki.lastSeen', JSON.stringify({ '0xa': { stage: 'nowhere', at: 'x' } }));
  assert.equal(readLastSeen('0xa', store), null);
  assert.equal(readLastSeen('0xa', null), null);
});

test('the oldest issues go past the limit', () => {
  const store = memory();
  for (let i = 0; i < 305; i++) writeLastSeen(`0x${i}`, seen(), store);
  assert.equal(readLastSeen('0x0', store), null);
  assert.equal(readLastSeen('0x4', store), null);
  assert.ok(readLastSeen('0x5', store));
  assert.ok(readLastSeen('0x304', store));
});

test('a first visit says nothing, unless the reader was added as a mover', () => {
  const now = { stage: 'discussion' as const, causes: 3, solutions: null, mover: false };
  assert.equal(catchUp(null, now, false), null);
  assert.deepEqual(catchUp(null, { ...now, mover: true }, false), { movedTo: null, newCauses: 0, newSolutions: 0, addedAsMover: true });
  // The starter was never added by anyone.
  assert.equal(catchUp(null, { ...now, mover: true }, true), null);
});

test('a move forward and new items are said; nothing new says nothing', () => {
  const before = seen({ stage: 'discussion', causes: 2, solutions: null });
  assert.deepEqual(catchUp(before, { stage: 'proposals', causes: 4, solutions: 1, mover: false }, false), {
    movedTo: 'proposals',
    newCauses: 2,
    newSolutions: 0,
    addedAsMover: false,
  });
  assert.equal(catchUp(before, { stage: 'discussion', causes: 2, solutions: null, mover: false }, false), null);
  // Fewer (a deleted cause) or unknown counts are not news.
  assert.equal(catchUp(before, { stage: 'discussion', causes: 1, solutions: null, mover: false }, false), null);
  assert.equal(catchUp(before, { stage: 'discussion', causes: null, solutions: null, mover: false }, false), null);
});

test('being a mover already is not news again', () => {
  const before = seen({ mover: true });
  assert.equal(catchUp(before, { stage: 'discussion', causes: 2, solutions: null, mover: true }, false), null);
});

test('each person on each data layer keeps records of their own', async () => {
  const { seenScope } = await import('./lastSeen.ts');
  const store = memory();
  const seen: LastSeen = { stage: 'vote', causes: 2, solutions: 3, mover: false, at: '2027-01-05T09:00:00.000Z' };
  writeLastSeen('0xissue', seen, store, seenScope(false, '0xAAA'));
  assert.deepEqual(readLastSeen('0xissue', store, seenScope(false, '0xaaa')), seen);
  assert.equal(readLastSeen('0xissue', store, seenScope(false, '0xbbb')), null);
  assert.equal(readLastSeen('0xissue', store, seenScope(true, '0xaaa')), null);
  assert.equal(seenScope(false, null), '');
});
