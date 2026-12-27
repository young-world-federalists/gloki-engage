// What a result waits for from its authors, as home reads it (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SeenStorage } from './lastSeen.ts';
import { interpolate } from '../i18n/plural.ts';
import { keepResultTodo, readResultTodos, resultTodoLine, todoItems, type ResultTodo } from './resultTodo.ts';

function memory(): SeenStorage {
  const items = new Map<string, string>();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}
const ME = 'real.0xa';
const todo = (over: Partial<ResultTodo> = {}): ResultTodo => ({ issueId: 'i', communityId: 'c', noAim: true, review: '2027-06-01', quiet: 2, ...over });
const t = ((_k: string, en: string, vars?: Record<string, string | number>) => interpolate(en, vars)) as never;
const tn = ((_k: string, n: number, f: { one: string; other: string }, vars?: Record<string, string | number>) => interpolate(n === 1 ? f.one : f.other, vars)) as never;

test('kept, replaced, per person; the last one opened comes first and 50 stay', () => {
  const store = memory();
  keepResultTodo(ME, todo(), store);
  keepResultTodo(ME, todo({ noAim: false, quiet: 0 }), store);
  assert.deepEqual(readResultTodos(ME, store), [todo({ noAim: false, quiet: 0 })]);
  assert.deepEqual(readResultTodos('demo.0xa', store), []);
  for (let n = 0; n < 60; n++) keepResultTodo(ME, todo({ issueId: `i${n}` }), store);
  const kept = readResultTodos(ME, store);
  assert.deepEqual([kept.length, kept[0].issueId, kept.some((e) => e.issueId === 'i')], [50, 'i59', false]);
});

test('broken storage reads as empty, a broken row says nothing false, and a full storage is quiet', () => {
  const store = memory();
  store.setItem(`gloki.resultTodo.${ME}`, '{not json');
  assert.deepEqual(readResultTodos(ME, store), []);
  store.setItem(`gloki.resultTodo.${ME}`, JSON.stringify([null, { issueId: 'x' }, { issueId: 'i', communityId: 'c', noAim: 'yes', review: 'soon', quiet: -1 }]));
  assert.deepEqual(readResultTodos(ME, store), [todo({ noAim: false, review: null, quiet: 0 })]);
  assert.doesNotThrow(() => keepResultTodo(ME, todo(), { getItem: () => null, setItem: () => { throw new Error('full'); } }));
  assert.deepEqual(readResultTodos(ME, null), []);
});

test('what is open: the review counts from its day on, though the page was last read before it', () => {
  assert.deepEqual(todoItems(todo(), '2027-05-31').map((i) => i.kind), ['aim', 'quiet']);
  assert.deepEqual(todoItems(todo(), '2027-06-01').map((i) => i.kind), ['aim', 'review', 'quiet']);
  assert.equal(resultTodoLine(todo(), 'Clean the well', '2027-06-01', t, tn),
    'Your part in the result of “Clean the well”: set the aim · the review date has come · 2 pledges have gone quiet');
  assert.equal(resultTodoLine(todo({ noAim: false, quiet: 0 }), 'Clean the well', '2027-05-31', t, tn), null);
  assert.match(resultTodoLine(todo({ noAim: false, review: null, quiet: 1 }), 'x', '2027-05-31', t, tn) ?? '', /1 pledge has gone quiet$/);
});
