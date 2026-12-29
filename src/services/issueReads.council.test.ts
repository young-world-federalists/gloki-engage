import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byClose, lookForDatesIn, orLater, stageAndClose, DATES_AFTER_MS } from './issueReads.ts';
import { voteRules } from './pathway/decisions.ts';
import { STAGE_LOG_PROPERTY, VOTE_PLAN_PROPERTY, stageLogValue, votePlanValue } from './pathway/plan.ts';
import type { VotePlanV1 } from '../types/pathway';

const T0 = '2026-12-20T10:00:00.000Z';
const ME = '0x00000000000000000000000000000000000000AA';
const iso = (hours: number) => new Date(Date.parse(T0) + hours * 3600e3).toISOString();
const vote = (over: Partial<VotePlanV1> = {}) => ({
  [STAGE_LOG_PROPERTY]: stageLogValue([{ stage: 'vote', at: T0, by: ME }]),
  [VOTE_PLAN_PROPERTY]: votePlanValue({
    v: 1, mode: 'open', rules: voteRules('A'), closesAt: iso(120), setAt: T0, setBy: ME, ballot: ['1', '2'], leftOff: [], ballotAt: T0, changes: [], ...over,
  }),
});

test('an answer in time is the answer; a late one is still handed over', async () => {
  const late: string[] = [];
  assert.deepEqual(await orLater(Promise.resolve('a'), (v) => late.push(v), 20), { value: 'a' });
  const slow = new Promise<string>((r) => setTimeout(() => r('b'), 40));
  assert.equal(await orLater(slow, (v) => late.push(v), 5), null);
  assert.deepEqual(late, []);
  await slow;
  await Promise.resolve();
  assert.deepEqual(late, ['b']);
});

test('a failure in time is thrown; a late one is dropped', async () => {
  await assert.rejects(orLater(Promise.reject(new Error('down')), () => assert.fail(), 20), /down/);
  const slow = new Promise<string>((_, no) => setTimeout(() => no(new Error('down')), 20));
  assert.equal(await orLater(slow, () => assert.fail(), 5), null);
  await new Promise((r) => setTimeout(r, 30));
});

test('a vote past its kept closing time reads as a Result; before it, its time is kept', () => {
  const before = Date.parse(iso(119));
  const after = Date.parse(iso(121));
  for (const mode of ['open', 'secret'] as const) {
    assert.deepEqual(stageAndClose('vote', vote({ mode }), before), { stage: 'vote', close: { at: iso(120), shows: true } });
    assert.deepEqual(stageAndClose('vote', vote({ mode }), after), { stage: 'mandate', close: null });
  }
  // Only planned to close then: nothing shows by itself, but the date still sorts it.
  assert.deepEqual(stageAndClose('vote', vote({ rules: voteRules('C') }), before), { stage: 'vote', close: { at: iso(120), shows: false } });
  assert.deepEqual(stageAndClose('vote', {}, before), { stage: 'vote', close: null });
  assert.deepEqual(stageAndClose('problem', vote(), after), { stage: 'problem', close: null });
});

test('the vote that closes next is first; no date, or one that has passed, comes last', () => {
  const list = [null, iso(48), iso(1), iso(12), undefined, iso(24)];
  assert.deepEqual([...list].sort((a, b) => byClose(a, b, Date.parse(iso(2)))).slice(0, 3), [iso(12), iso(24), iso(48)]);
  assert.equal(byClose(null, undefined, 0), 0);
});

test('only a new issue is looked at again for its dates, a few times', () => {
  const now = Date.parse(T0);
  assert.deepEqual([0, 1, 2, 3].map((n) => lookForDatesIn(now - 5000, n, now)), [...DATES_AFTER_MS, null]);
  assert.equal(lookForDatesIn(now - 3600e3, 0, now), null);
  assert.equal(lookForDatesIn(undefined, 0, now), null);
});
