import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockOffset, keepVoteClock, onVoteClock, setClockOffset, voteClockReady, voteNow } from './voteClock.ts';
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

test('a kept answer never leaves a wrong clock further out than it was', () => {
  // The true time is ten minutes after the date (a cache kept the answer and its date): a clock 3 minutes ahead.
  const truth = at + 600_000;
  const offset = clockOffset(header, '600', truth + 180_000, truth + 180_000) ?? Number.NaN;
  assert.ok(Math.abs(180_000 + offset) <= 180_000, `${180_000 + offset} ms out, was 180000`);
  // A clock three minutes behind the date itself.
  assert.equal(clockOffset(header, '600', at - 180_000, at - 180_000), 180_000);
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

test('the clock is asked of the site alone, told when it changes, and right again once the device\'s own is', async () => {
  const globals = globalThis as unknown as Record<string, unknown>;
  const real = Date.now;
  const heardBy: Record<string, () => void> = {};
  const asked: [string, RequestInit][] = [];
  let online = false;
  let ahead = DAY;
  Date.now = () => real() + ahead;
  globals.document = { visibilityState: 'visible', addEventListener: (name: string, f: () => void) => { heardBy[name] = f; } };
  globals.window = { addEventListener: (name: string, f: () => void) => { heardBy[name] = f; } };
  const fetchWas = globals.fetch;
  globals.fetch = async (url: string, init: RequestInit) => {
    asked.push([url, init]);
    if (!online) throw new TypeError('Failed to fetch');
    return { ok: true, headers: new Headers({ date: new Date(real()).toUTCString() }) };
  };
  let told = 0;
  const stop = onVoteClock(() => { told += 1; });
  const out = () => Math.abs(voteNow() - real());
  const settle = () => new Promise((done) => setTimeout(done, 5));
  try {
    setClockOffset(0);
    told = 0;
    keepVoteClock('/app/');
    await voteClockReady();
    // Offline at the start: the device's clock stands, and is put right when the connection comes.
    assert.ok(out() > DAY / 2);
    online = true;
    heardBy.online();
    await settle();
    assert.ok(out() < 5000);
    assert.equal(told, 1);
    // The person sets the clock right with the page open: never a day behind, not even before the next answer.
    ahead = 0;
    assert.ok(out() < 5000);
    // Back on the page within the minute: a clock that jumped is asked about at once.
    const before = asked.length;
    heardBy.visibilitychange();
    await settle();
    assert.equal(asked.length, before + 1);
    assert.ok(out() < 5000);
    heardBy.visibilitychange();
    await settle();
    assert.equal(asked.length, before + 1);
    // The same request every time: nothing in it says who asks, or why.
    for (const request of asked) assert.deepEqual(request, ['/app/', { method: 'HEAD', cache: 'no-store', credentials: 'omit' }]);
  } finally {
    stop();
    Date.now = real;
    globals.fetch = fetchWas;
    delete globals.document;
    delete globals.window;
    setClockOffset(0);
  }
});
