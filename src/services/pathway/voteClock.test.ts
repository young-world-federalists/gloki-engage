import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockOffset, setClockOffset, voteNow } from './voteClock.ts';
import { makeVotePlan, resultIsOut, shownStage, votePlanValue, VOTE_PLAN_PROPERTY } from './plan.ts';
import { voteRules } from './decisions.ts';

const DAY = 24 * 60 * 60 * 1000;
const at = Date.parse('2026-12-20T10:00:00Z');
const header = new Date(at).toUTCString();

test('a clock near the site\'s is left alone, one far off is corrected both ways', () => {
  assert.equal(clockOffset(header, null, at + 200, at + 900), 0);
  assert.equal(clockOffset(header, null, at - 90_000, at - 89_000), 0);
  assert.equal(clockOffset(header, null, at + DAY, at + DAY), -DAY);
  assert.equal(clockOffset(header, null, at - DAY, at - DAY), DAY);
});

test('an answer a cache kept for ten minutes never makes a right clock wrong', () => {
  assert.equal(clockOffset(header, '600', at + 600_000, at + 600_300), 0);
  assert.equal(clockOffset(header, '600', at, at + 300), 0);
});

test('no date, a date that is none, or a clock set during the request says nothing', () => {
  assert.equal(clockOffset(null, null, at, at), null);
  assert.equal(clockOffset('yesterday', null, at, at), null);
  assert.equal(clockOffset(header, null, at, at - DAY), null);
  assert.equal(clockOffset(header, null, at, at + DAY), null);
});

test('a phone a day ahead does not show the count so far as the result, one a day behind does not hold the ballot', () => {
  const real = Date.now();
  const planned = (closes: number) => {
    const made = makeVotePlan({
      mode: 'open', rules: voteRules(), closesAt: new Date(closes).toISOString(), setAt: new Date(closes - 3 * DAY).toISOString(),
      setBy: '0xA', ballot: { ballot: ['1', '2'], leftOff: [] },
    });
    assert.ok(made.ok);
    return { [VOTE_PLAN_PROPERTY]: votePlanValue(made.plan), stage_log: JSON.stringify([{ stage: 'vote', at: made.plan.setAt, by: '0xA' }]) };
  };
  try {
    // The device says `real`; the true time is 12 hours earlier, then 12 hours later.
    setClockOffset(-DAY / 2);
    assert.ok(Math.abs(voteNow() - (real - DAY / 2)) < 5000);
    assert.equal(shownStage('vote', planned(real - DAY / 4)), 'vote');
    setClockOffset(DAY / 2);
    assert.equal(resultIsOut(planned(real + DAY / 4), 'vote'), true);
    setClockOffset(null);
    assert.equal(resultIsOut(planned(real + DAY / 4), 'vote'), true);
  } finally {
    setClockOffset(0);
  }
});
