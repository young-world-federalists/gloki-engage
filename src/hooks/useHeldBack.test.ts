import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heldBackOrder, waitingKeys, type HeldItem } from './useHeldBack.ts';

const others = (...keys: string[]): HeldItem[] => keys.map((key) => ({ key, mine: false }));
const mine = (key: string): HeldItem => ({ key, mine: true });

test('before the first load nothing is held and nothing is fixed', () => {
  assert.equal(heldBackOrder(null, others('a'), false), null);
  assert.deepEqual(waitingKeys(null, others('a')), []);
});

test('the first loaded list shows whole, in its own order', () => {
  assert.deepEqual(heldBackOrder(null, others('b', 'a', 'c'), true), ['b', 'a', 'c']);
});

test('an empty first list is a baseline too: what comes later waits', () => {
  const shown = heldBackOrder(null, [], true);
  assert.deepEqual(shown, []);
  const list = others('a');
  assert.deepEqual(heldBackOrder(shown, list, true), []);
  assert.deepEqual(waitingKeys(heldBackOrder(shown, list, true), list), ['a']);
});

test("others' new items wait, wherever the list puts them", () => {
  const shown = ['a', 'b'];
  const list = others('n1', 'a', 'n2', 'b');
  const order = heldBackOrder(shown, list, true);
  assert.deepEqual(order, ['a', 'b']);
  assert.deepEqual(waitingKeys(order, list), ['n1', 'n2']);
});

test('the order shown stays frozen when the list re-sorts', () => {
  const shown = ['a', 'b', 'c'];
  assert.deepEqual(heldBackOrder(shown, others('c', 'a', 'b'), true), ['a', 'b', 'c']);
});

test('your own new item shows at once, after the shown item the list puts before it', () => {
  const shown = ['a', 'b', 'c'];
  const list = [...others('a', 'b'), mine('m'), ...others('c')];
  assert.deepEqual(heldBackOrder(shown, list, true), ['a', 'b', 'm', 'c']);
});

test('your own new item goes first when the list puts it first (newest first)', () => {
  const shown = ['a', 'b'];
  assert.deepEqual(heldBackOrder(shown, [mine('m'), ...others('a', 'b')], true), ['m', 'a', 'b']);
});

test('your own new item goes last when the list puts it last (oldest first)', () => {
  const shown = ['a', 'b'];
  assert.deepEqual(heldBackOrder(shown, [...others('a', 'b'), mine('m')], true), ['a', 'b', 'm']);
});

test("your item placed among others' waiting items still shows, and theirs still wait", () => {
  const shown = ['a'];
  const list = [...others('a', 'n1'), mine('m'), ...others('n2')];
  const order = heldBackOrder(shown, list, true);
  assert.deepEqual(order, ['a', 'm']);
  assert.deepEqual(waitingKeys(order, list), ['n1', 'n2']);
});

test('two of your own new items keep the list order between them', () => {
  const shown = ['a'];
  const list = [mine('m1'), mine('m2'), ...others('a')];
  assert.deepEqual(heldBackOrder(shown, list, true), ['m1', 'm2', 'a']);
});

test('the frozen order holds on the next read (no change, no loop)', () => {
  const list = [...others('a', 'b'), mine('m'), ...others('n')];
  const once = heldBackOrder(['b', 'a'], list, true);
  const twice = heldBackOrder(once, list, true);
  // m follows b in the list, so it goes right after b in the frozen order.
  assert.deepEqual(once, ['b', 'm', 'a']);
  assert.deepEqual(twice, once);
});

test('an item gone from the list goes from the order', () => {
  assert.deepEqual(heldBackOrder(['a', 'b', 'c'], others('a', 'c'), true), ['a', 'c']);
});

test('"Show" (a new baseline from the list) takes the list order and leaves nothing waiting', () => {
  const list = others('n1', 'c', 'a', 'b');
  const shown = list.map((item) => item.key);
  const order = heldBackOrder(shown, list, true);
  assert.deepEqual(order, ['n1', 'c', 'a', 'b']);
  assert.deepEqual(waitingKeys(order, list), []);
});
