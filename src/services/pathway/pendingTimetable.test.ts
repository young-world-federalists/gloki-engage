import test from 'node:test';
import assert from 'node:assert/strict';
import { forgetPendingTimetable, keepPendingTimetable, pendingFrom, readPendingTimetable, type PendingStorage } from './pendingTimetable.ts';
import { makeTimetable, type Timetable } from './shortPath.ts';

const NOW = Date.parse('2026-12-26T12:00:00.000Z');
const DAY = 86_400_000;

function memory(): PendingStorage & { held: Map<string, string> } {
  const held = new Map<string, string>();
  return { held, getItem: (k) => held.get(k) ?? null, setItem: (k, v) => void held.set(k, v), removeItem: (k) => void held.delete(k) };
}

test('kept per person and issue, and forgotten', () => {
  const s = memory();
  const t = makeTimetable('four', NOW);
  keepPendingTimetable('0xAB', 'i1', t, s);
  assert.deepEqual(readPendingTimetable('0xab', 'i1', s), t);
  assert.equal(readPendingTimetable('0xab', 'i2', s), null);
  assert.equal(readPendingTimetable('0xcd', 'i1', s), null);
  forgetPendingTimetable('0xab', 'i1', s);
  assert.equal(s.held.size, 0);
});

test('no storage, a storage that refuses and a broken value lose nothing but the offer', () => {
  const t = makeTimetable('two', NOW);
  const refusing: PendingStorage = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };
  for (const s of [null, refusing]) {
    keepPendingTimetable('a', 'i', t, s);
    assert.equal(readPendingTimetable('a', 'i', s), null);
    forgetPendingTimetable('a', 'i', s);
  }
  const s = memory();
  s.setItem('gloki.timetable.a.i', '{"v":1');
  assert.equal(readPendingTimetable('a', 'i', s), null);
});

test('a later try: a fixed length counts from then, picked dates stay', () => {
  const later = NOW + 5 * DAY;
  assert.deepEqual(pendingFrom(makeTimetable('two', NOW), later), makeTimetable('two', later));
  const meetings: Timetable = { ...makeTimetable('two', NOW), kind: 'meetings' };
  assert.equal(pendingFrom(meetings, later), meetings);
});
