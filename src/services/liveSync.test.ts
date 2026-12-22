import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEBOUNCE_MS,
  HIDDEN_CATCH_UP_MS,
  SAY_BURST_MS,
  SAY_MAX_WAIT_MS,
  debounce,
  statusVoice,
  streamCatchUp,
  visibilityCatchUp,
  type Clock,
} from './liveSync.ts';

/** A clock the test moves by hand. */
function handClock() {
  let now = 0;
  let id = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const clock: Clock = {
    now: () => now,
    later: (run, ms) => {
      timers.set(++id, { at: now + ms, run });
      return id;
    },
    cancel: (handle) => {
      timers.delete(handle as number);
    },
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      timers.delete(next[0]);
      now = next[1].at;
      next[1].run();
    }
    now = end;
  };
  return { clock, advance, waiting: () => timers.size };
}

test('a burst of pokes calls once, 300 ms after the last', () => {
  const { clock, advance } = handClock();
  let calls = 0;
  const d = debounce(() => calls++, DEBOUNCE_MS, clock);
  d.poke();
  advance(100);
  d.poke();
  advance(100);
  d.poke();
  advance(299);
  assert.equal(calls, 0);
  advance(1);
  assert.equal(calls, 1);
  advance(5000);
  assert.equal(calls, 1);
});

test('pokes further apart than the wait each call', () => {
  const { clock, advance } = handClock();
  let calls = 0;
  const d = debounce(() => calls++, DEBOUNCE_MS, clock);
  d.poke();
  advance(400);
  d.poke();
  advance(400);
  assert.equal(calls, 2);
});

test('a wait of 0 calls at once on every poke, as before', () => {
  const { clock, waiting } = handClock();
  let calls = 0;
  const d = debounce(() => calls++, 0, clock);
  d.poke();
  d.poke();
  d.poke();
  assert.equal(calls, 3);
  assert.equal(waiting(), 0);
});

test('cancel forgets a waiting call', () => {
  const { clock, advance, waiting } = handClock();
  let calls = 0;
  const d = debounce(() => calls++, DEBOUNCE_MS, clock);
  d.poke();
  d.cancel();
  advance(1000);
  assert.equal(calls, 0);
  assert.equal(waiting(), 0);
});

test('each subscriber has its own wait', () => {
  const { clock, advance } = handClock();
  const calls = { a: 0, b: 0 };
  const a = debounce(() => calls.a++, DEBOUNCE_MS, clock);
  const b = debounce(() => calls.b++, DEBOUNCE_MS, clock);
  a.poke();
  advance(200);
  b.poke();
  advance(100);
  assert.deepEqual(calls, { a: 1, b: 0 });
  advance(200);
  assert.deepEqual(calls, { a: 1, b: 1 });
});

test('the stream: open after reconnecting catches up, the first open does not', () => {
  const told = streamCatchUp();
  assert.equal(told('closed'), false);
  assert.equal(told('connecting'), false);
  assert.equal(told('open'), false);
  assert.equal(told('reconnecting'), false);
  assert.equal(told('open'), true);
  // Open twice in a row (a repeated report) is not a second catch-up.
  assert.equal(told('open'), false);
});

test('the stream: open again after it was closed (turned back on) catches up', () => {
  const told = streamCatchUp();
  told('connecting');
  told('open');
  assert.equal(told('closed'), false);
  assert.equal(told('connecting'), false);
  assert.equal(told('open'), true);
});

test('the stream: closed before it ever opened is not a loss', () => {
  const told = streamCatchUp();
  told('closed');
  told('connecting');
  assert.equal(told('open'), false);
});

test('the tab: back after 30 s hidden catches up, sooner does not', () => {
  const { clock, advance } = handClock();
  const told = visibilityCatchUp(clock);
  assert.equal(told(false), false);
  advance(HIDDEN_CATCH_UP_MS - 1);
  assert.equal(told(true), false);
  told(false);
  advance(HIDDEN_CATCH_UP_MS);
  assert.equal(told(true), true);
  // Visible again without having been hidden: nothing to catch up.
  assert.equal(told(true), false);
});

test('the tab: hidden when the page started counts from then', () => {
  const { clock, advance } = handClock();
  const told = visibilityCatchUp(clock, true);
  advance(HIDDEN_CATCH_UP_MS + 5);
  assert.equal(told(true), true);
});

test('the tab: a second hidden report does not restart the count', () => {
  const { clock, advance } = handClock();
  const told = visibilityCatchUp(clock);
  told(false);
  advance(20_000);
  told(false);
  advance(10_000);
  assert.equal(told(true), true);
});

test('the status region says one message per burst: the last, once quiet for a second', () => {
  const { clock, advance } = handClock();
  const voice = statusVoice(clock);
  let changes = 0;
  voice.subscribe(() => changes++);
  voice.say('New causes: 1');
  advance(400);
  voice.say('New causes: 2');
  advance(400);
  voice.say('New causes: 3');
  advance(SAY_BURST_MS - 1);
  assert.equal(voice.current(), '');
  advance(1);
  assert.equal(voice.current(), 'New causes: 3');
  assert.equal(changes, 1);
});

test('the status region does not wait for ever while messages keep coming', () => {
  const { clock, advance } = handClock();
  const voice = statusVoice(clock);
  for (let i = 1; i <= 10; i++) {
    voice.say(`Points: ${i} of 100`);
    advance(500);
  }
  // A message every 500 ms: the latest is said at the 3 s mark, then a new burst begins.
  assert.equal(SAY_MAX_WAIT_MS, 3000);
  assert.equal(voice.current(), 'Points: 6 of 100');
});

test('the same words again are emptied first, so they are read again', () => {
  const { clock, advance } = handClock();
  const voice = statusVoice(clock);
  const seen: string[] = [];
  voice.subscribe(() => seen.push(voice.current()));
  voice.say('New solutions: 1');
  advance(SAY_BURST_MS);
  voice.say('New solutions: 1');
  advance(SAY_BURST_MS + 200);
  assert.deepEqual(seen, ['New solutions: 1', '', 'New solutions: 1']);
});
