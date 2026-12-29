import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANSWER_SHARED_MS,
  CLIENT_FIRST_DELAY_MS,
  DEBOUNCE_MS,
  HIDDEN_CATCH_UP_MS,
  HOLD_MAX_MS,
  READ_GAP_MS,
  RECONNECT_MAX_MS,
  RECONNECT_SHORT_FOR_MS,
  SAY_BURST_MS,
  SAY_MAX_WAIT_MS,
  contractHolds,
  debounce,
  openingReadIn,
  reconnectDelay,
  reconnectPacer,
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

// The client's wait before its next try, as @ouripoupko/ibc 0.2.0 works it out.
const clientWait = (base: number, failures: number): number => Math.min(base * 2 ** failures, 30_000);

test('the stream: waits of 1 s, 2 s, then every 3 s while it is down', () => {
  assert.deepEqual([0, 1, 2, 3, 10, 200].map(reconnectDelay), [1000, 2000, 3000, 3000, 3000, 3000]);
});

test('the stream: the pacer makes the client wait the short times, whatever its own count says', () => {
  const { clock, advance } = handClock();
  const pace = reconnectPacer(clock);
  assert.equal(pace('connecting'), null);
  assert.equal(pace('open'), null);
  const waits: number[] = [];
  for (let failures = 0; failures < 40; failures++) {
    const base = pace('reconnecting');
    assert.ok(base !== null);
    const wait = clientWait(base, failures);
    waits.push(wait);
    advance(wait);
  }
  assert.deepEqual(waits.slice(0, 4), [1000, 2000, 3000, 3000]);
  assert.ok(waits.every((w) => w <= RECONNECT_MAX_MS));
});

test('the stream: open again starts the count again', () => {
  const { clock, advance } = handClock();
  const pace = reconnectPacer(clock);
  for (let failures = 0; failures < 5; failures++) {
    clientWait(pace('reconnecting')!, failures);
    advance(3000);
  }
  assert.equal(pace('open'), null);
  assert.equal(clientWait(pace('reconnecting')!, 0), 1000);
});

test('the stream: down for ten minutes, the client takes its own back-off again', () => {
  const { clock, advance } = handClock();
  const pace = reconnectPacer(clock);
  let failures = 0;
  let base = pace('reconnecting')!;
  while (clock.now() < RECONNECT_SHORT_FOR_MS) {
    advance(clientWait(base, failures));
    failures += 1;
    base = pace('reconnecting')!;
  }
  assert.equal(base, CLIENT_FIRST_DELAY_MS);
  assert.equal(clientWait(base, failures), 30_000);
});

test('a debounce says whether a call waits', () => {
  const { clock, advance } = handClock();
  const d = debounce(() => {}, DEBOUNCE_MS, clock);
  assert.equal(d.pending(), false);
  d.poke();
  assert.equal(d.pending(), true);
  advance(DEBOUNCE_MS);
  assert.equal(d.pending(), false);
});

test('a hold is told when it starts and when its last holder lets go, once', () => {
  const { clock } = handClock();
  const holds = contractHolds(clock);
  const told: string[] = [];
  holds.watch((id) => told.push(`hold ${id}`), (id) => told.push(`release ${id}`));
  const a = holds.hold('x');
  const b = holds.hold('x');
  assert.equal(holds.held('x'), true);
  a();
  a();
  assert.equal(holds.held('x'), true);
  b();
  assert.equal(holds.held('x'), false);
  assert.deepEqual(told, ['hold x', 'release x']);
});

test('a hold ends by itself after 30 s', () => {
  const { clock, advance } = handClock();
  const holds = contractHolds(clock);
  let released = 0;
  holds.watch(() => {}, () => released++);
  const release = holds.hold('x');
  advance(HOLD_MAX_MS - 1);
  assert.equal(holds.held('x'), true);
  advance(1);
  assert.equal(holds.held('x'), false);
  assert.equal(released, 1);
  release();
  assert.equal(released, 1);
});

test('a subscriber held through a burst of writes reads once when the hold ends', () => {
  // The rule useContractSync follows: a poke while held waits; a call already waiting when the
  // hold starts waits too; each waits once, whatever the number of pokes.
  const { clock, advance } = handClock();
  const holds = contractHolds(clock);
  let reads = 0;
  const call = debounce(() => reads++, DEBOUNCE_MS, clock);
  let waiting = false;
  const poke = () => {
    if (holds.held('x')) waiting = true;
    else call.poke();
  };
  holds.watch(
    () => {
      if (call.pending()) {
        call.cancel();
        waiting = true;
      }
    },
    () => {
      if (waiting) {
        waiting = false;
        call.poke();
      }
    },
  );
  poke(); // an event just before the page's own move
  const release = holds.hold('x');
  advance(DEBOUNCE_MS * 3);
  poke();
  advance(800);
  poke();
  poke();
  advance(DEBOUNCE_MS * 3);
  assert.equal(reads, 0);
  release();
  advance(DEBOUNCE_MS);
  assert.equal(reads, 1);
});

test('a subscriber is never called twice within a second: a burst soon after waits for the gap', () => {
  const { clock, advance } = handClock();
  const at: number[] = [];
  const d = debounce(() => at.push(clock.now()), DEBOUNCE_MS, clock, READ_GAP_MS);
  d.poke(); // the vote's plan
  advance(DEBOUNCE_MS);
  assert.deepEqual(at, [300]);
  advance(400);
  d.poke(); // its move, 700 ms after the first event
  advance(DEBOUNCE_MS);
  assert.deepEqual(at, [300], 'waits for the gap');
  assert.equal(d.pending(), true);
  advance(DEBOUNCE_MS);
  assert.deepEqual(at, [300, 1300]);
  advance(3000);
  d.poke(); // a later write: no wait beyond the debounce
  advance(DEBOUNCE_MS);
  assert.deepEqual(at, [300, 1300, 4600]);
});

test('an issue page always reads when it opens on a copy a list held, however old or new', () => {
  const now = 10 * 60 * 60_000;
  // A card's copy of an hour ago, or of a minute ago: at once.
  assert.equal(openingReadIn(now - 60 * 60_000, now), 0);
  assert.equal(openingReadIn(now - 60_000, now), 0);
  // Read a moment ago, perhaps before the issue's dates were written: once that answer is no longer handed out again.
  for (const age of [300, 1500, 2000]) {
    const wait = openingReadIn(now - age, now);
    assert.ok(wait !== null && age + wait > ANSWER_SHARED_MS, `${age} ms`);
  }
  // The page's own first read has just started: no second one.
  assert.equal(openingReadIn(now, now), null);
  assert.equal(openingReadIn(now - 20, now), null);
});
