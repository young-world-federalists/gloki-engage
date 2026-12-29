// Starred and hidden communities belong to one person (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import reducer, { hydratePreferences, toggleHide, toggleStar } from './preferencesSlice.ts';

function storage(items: Record<string, string> = {}) {
  const kept = new Map(Object.entries(items));
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
  });
  return kept;
}
const as = (agent: string | null, state = reducer(undefined, { type: 'start' })) => reducer(state, hydratePreferences({ agent }));

test('the next person on the browser gets none of the last one’s', () => {
  storage();
  let state = reducer(reducer(as('0xA'), toggleStar('one')), toggleHide('two'));
  state = as('0xB', state);
  assert.deepEqual([state.starred, state.hidden], [[], []]);
  state = as('0xa', state);
  assert.deepEqual([state.starred, state.hidden], [['one'], ['two']]);
});

test('what was kept before goes to the first person who signs in, once', () => {
  const kept = storage({ communityPreferences: '{"starred":["one"],"hidden":["two"]}' });
  assert.deepEqual(as('0xA').hidden, ['two']);
  assert.equal(kept.has('communityPreferences'), false);
  assert.deepEqual(as('0xB').starred, []);
  assert.deepEqual(as('0xA').starred, ['one']);
});

test('signed out, or with damaged or blocked storage, there is nothing and no crash', () => {
  storage({ 'communityPreferences:0xa': 'null', 'communityPreferences:0xb': '{' });
  for (const agent of [null, '0xA', '0xB']) assert.deepEqual(as(agent).starred, []);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('denied'); } });
  assert.deepEqual(reducer(as('0xA'), toggleStar('one')).starred, ['one']);
});
