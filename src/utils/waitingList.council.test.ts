import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAgents, MAX_LET_IN, mostWaiting, toggleTick } from './waitingList.ts';

const agent = (n: number): string => `0x${(n + 1).toString(16).padStart(40, 'a')}`;
const many = (n: number): string[] => Array.from({ length: n }, (_, i) => agent(i));

test('an empty list lets no one in', () => {
  assert.throws(() => cleanAgents([]));
});

test('twenty people go in one approval, twenty-one do not', () => {
  assert.equal(cleanAgents(many(20)).length, 20);
  assert.throws(() => cleanAgents(many(21)));
});

test('repeats are removed, whatever their capitals, before the limit is counted', () => {
  const upper = `0x${agent(0).slice(2).toUpperCase()}`;
  assert.deepEqual(cleanAgents([agent(0), upper, agent(1), agent(0)]), [agent(0), agent(1)]);
  assert.equal(cleanAgents([...many(20), agent(3)]).length, 20);
});

test('one thing that is not an agent id refuses the whole list', () => {
  for (const bad of ['', 'Amina', '0x12', `0x${'0'.repeat(40)}`, ` ${agent(0)}`, `0x${'a'.repeat(64)}`]) {
    assert.throws(() => cleanAgents([agent(0), bad]), `"${bad}" passed`);
  }
});

test('a tick goes on and off, and never past the limit', () => {
  let ticked = new Set<string>();
  ticked = toggleTick(ticked, 'a', 2);
  ticked = toggleTick(ticked, 'b', 2);
  assert.deepEqual([...toggleTick(ticked, 'c', 2)], ['a', 'b']);
  assert.deepEqual([...toggleTick(ticked, 'a', 2)], ['b']);
  assert.deepEqual([...ticked], ['a', 'b'], 'the set given is not changed');
  assert.equal(MAX_LET_IN, 20);
});

test('the community with the most people waiting', () => {
  assert.equal(mostWaiting([]), '');
  assert.equal(mostWaiting([{ community: 'x' }, { community: 'y' }, { community: 'y' }]), 'y');
  assert.equal(mostWaiting([{ community: 'x' }, { community: 'y' }]), 'x');
});
