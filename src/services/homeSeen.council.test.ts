// What home last showed a person, and the news since (npm run test:council).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SeenStorage } from './lastSeen.ts';
import { homeBaseline, homeNews, linesNow, nothingNeedsReader, notesSince, readHomeSeen, roundMayBeOpen, writeHomeSeen, type HomeSeen } from './homeSeen.ts';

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

test('an issue the last visit did not list is new only when it was made since', () => {
  const at = Date.parse(BEFORE.at);
  const listed = (createdAt?: number) => homeNews(BEFORE, [{ issueId: 'd', stage: 'vote', createdAt }], none);
  assert.deepEqual(listed(at - 86_400_000), []);
  assert.deepEqual(listed(at + 1000), [{ kind: 'new', issueId: 'd' }]);
  // No date: as before.
  for (const none of [undefined, 0]) assert.equal(listed(none).length, 1);
});

test('a reload keeps the visit home compares with; half an hour later the newer one takes over', () => {
  const store = memory();
  const at = Date.parse('2027-01-08T09:00:00.000Z');
  const minutes = (n: number) => at + n * 60_000;
  const visit = (now: number, stage: 'vote' | 'mandate') => {
    const before = homeBaseline(readHomeSeen('real.0xa', store), now);
    writeHomeSeen('real.0xa', { at: new Date(now).toISOString(), stages: { b: stage }, ...(before ? { before } : {}) }, store);
    return before;
  };
  // A first visit has nothing to compare with; its reload has that visit.
  assert.equal(visit(minutes(0), 'vote'), null);
  assert.deepEqual(visit(minutes(5), 'vote'), { at: new Date(minutes(0)).toISOString(), stages: { b: 'vote' } });
  const first = { at: new Date(minutes(5)).toISOString(), stages: { b: 'vote' } };
  assert.deepEqual(visit(minutes(600), 'mandate'), first);
  assert.deepEqual(visit(minutes(601), 'mandate'), first);
  assert.deepEqual(visit(minutes(630), 'mandate'), first);
  assert.deepEqual(visit(minutes(660), 'mandate'), { at: new Date(minutes(630)).toISOString(), stages: { b: 'mandate' } });
});

test('a record from before the earlier visit was kept, or with a broken one, still reads', () => {
  const store = memory();
  for (const before of [undefined, null, 'x', { at: 'soon', stages: {} }]) {
    store.setItem('gloki.homeSeen.real.0xa', JSON.stringify({ ...BEFORE, before }));
    assert.deepEqual(readHomeSeen('real.0xa', store), BEFORE);
  }
});

test('home says nothing needs the reader only when it knows that', () => {
  const quiet = { complete: true, waiting: 0, active: [{ read: true, secret: false }] };
  assert.equal(nothingNeedsReader(quiet), true);
  assert.equal(nothingNeedsReader({ ...quiet, active: [] }), true);
  assert.equal(nothingNeedsReader({ ...quiet, waiting: 1 }), false);
  assert.equal(nothingNeedsReader({ ...quiet, complete: false }), false);
  assert.equal(nothingNeedsReader({ ...quiet, active: [{ read: false, secret: false }] }), false);
});

test('while a secret vote is on, home never says that nothing needs the reader', () => {
  assert.equal(nothingNeedsReader({ complete: true, waiting: 0, active: [{ read: true, secret: false }, { read: true, secret: true }] }), false);
});

test('a pilot round before its close counts as an open secret vote, for every member alike', () => {
  const settings = JSON.stringify({ v: 1, voteCloses: '2027-01-20T18:00:00+01:00' });
  const close = Date.parse('2027-01-20T17:00:00Z');
  assert.equal(roundMayBeOpen(settings, close - 1), true);
  assert.equal(roundMayBeOpen(settings, close), false);
  // Settings or a clock that cannot be read: it may be open.
  for (const broken of ['', 'null', '{not json', '{"v":1}', '{"voteCloses":"soon"}']) assert.equal(roundMayBeOpen(broken, close + 1), true, broken);
  assert.equal(roundMayBeOpen(settings, NaN), true);
});

test('a line kept from before home stopped reading its issue does not count as read', () => {
  const lines = { a: { read: true, line: { secret: false } }, b: { read: true, line: { secret: true } }, c: { read: true, line: null } };
  assert.deepEqual(linesNow(['a', 'b', 'c', 'd'], ['a', 'b', 'd'], lines), [
    { read: true, secret: false }, { read: true, secret: true }, { read: false, secret: false }, { read: false, secret: false },
  ]);
  // Read at Problem, now a seventh open vote: home does not say that nothing needs the reader.
  assert.equal(nothingNeedsReader({ complete: true, waiting: 0, active: linesNow(['a'], [], lines) }), false);
  assert.equal(nothingNeedsReader({ complete: true, waiting: 0, active: linesNow(['a'], ['a'], lines) }), true);
});
