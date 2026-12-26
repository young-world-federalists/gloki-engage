// What home last showed a person, and the news since (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SeenStorage } from './lastSeen.ts';
import { homeNews, notesSince, readHomeSeen, writeHomeSeen, type HomeSeen } from './homeSeen.ts';

function memory(): SeenStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

const BEFORE: HomeSeen = { at: '2027-01-05T09:00:00.000Z', stages: { a: 'problem', b: 'vote', c: 'proposals' } };
const none = () => null;

test('each person on each data layer has a record of their own', () => {
  const store = memory();
  writeHomeSeen('real.0xa', BEFORE, store);
  assert.deepEqual(readHomeSeen('real.0xa', store), BEFORE);
  assert.equal(readHomeSeen('real.0xb', store), null);
  assert.equal(readHomeSeen('demo.0xa', store), null);
  assert.equal(readHomeSeen('', store), null);
});

test('a broken record reads as none, and unknown steps are dropped', () => {
  const store = memory();
  store.setItem('gloki.homeSeen.real.0xa', '{not json');
  assert.equal(readHomeSeen('real.0xa', store), null);
  store.setItem('gloki.homeSeen.real.0xa', JSON.stringify({ at: BEFORE.at, stages: { a: 'vote', b: 'elsewhere' } }));
  assert.deepEqual(readHomeSeen('real.0xa', store), { at: BEFORE.at, stages: { a: 'vote' } });
});

test('a first visit has no news', () => {
  assert.deepEqual(homeNews(null, [{ issueId: 'a', stage: 'vote' }], none), []);
});

test('new issues and issues that moved on are news; one that went nowhere is not', () => {
  const news = homeNews(BEFORE, [
    { issueId: 'd', stage: 'problem' },
    { issueId: 'a', stage: 'discussion' },
    { issueId: 'b', stage: 'mandate' },
    { issueId: 'c', stage: 'proposals' },
  ], none);
  assert.deepEqual(news, [
    { kind: 'new', issueId: 'd' },
    { kind: 'moved', issueId: 'a', to: 'discussion' },
    { kind: 'moved', issueId: 'b', to: 'mandate' },
  ]);
});

test('an issue opened since, at the step it has now, is not news on home', () => {
  const opened = (id: string) => (id === 'b' ? { stage: 'mandate' as const, at: '2027-01-06T09:00:00.000Z' } : null);
  assert.deepEqual(homeNews(BEFORE, [{ issueId: 'b', stage: 'mandate' }], opened), []);
  // Opened before the last home visit: still news.
  const early = () => ({ stage: 'mandate' as const, at: '2027-01-04T09:00:00.000Z' });
  assert.equal(homeNews(BEFORE, [{ issueId: 'b', stage: 'mandate' }], early).length, 1);
});

test('notes since the last visit are news, except the reader\'s own and those already seen on the issue', () => {
  const notes = [
    { at: '2027-01-07T10:00:00.000Z', text: 'Mine', by: '0xME' },
    { at: '2027-01-06T10:00:00.000Z', text: 'Sent to the council', by: '0xother' },
    { at: '2027-01-04T10:00:00.000Z', text: 'Old', by: '0xother' },
  ];
  assert.deepEqual(notesSince(BEFORE, 'b', notes, '0xme', null), [
    { kind: 'note', issueId: 'b', at: '2027-01-06T10:00:00.000Z', text: 'Sent to the council' },
  ]);
  assert.deepEqual(notesSince(BEFORE, 'b', notes, '0xme', { stage: 'mandate', at: '2027-01-06T12:00:00.000Z' }), []);
  assert.deepEqual(notesSince(null, 'b', notes, '0xme', null), []);
});
