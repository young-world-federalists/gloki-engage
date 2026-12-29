import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GATE, isBusy, readGates, type GateClock } from './readGate.ts';
import { errorKind } from './errorText.ts';

/** A clock the test moves by hand. */
function handClock() {
  let now = 0;
  let timers: { at: number; run: () => void }[] = [];
  const clock: GateClock = {
    now: () => now,
    later: (run, ms) => {
      timers.push({ at: now + ms, run });
      return 0 as unknown as ReturnType<typeof setTimeout>;
    },
    random: () => 0.5,
  };
  const settle = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const advance = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      await settle();
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      timers = timers.filter((t) => t !== next);
      now = next.at;
      next.run();
    }
    now = end;
    await settle();
  };
  return { clock, advance, settle };
}

test('a burst starts at once up to the limit; the rest follow at the steady rate', async () => {
  const { clock, advance, settle } = handClock();
  const gated = readGates(clock);
  const started: number[] = [];
  const all = Array.from({ length: 30 }, (_, i) => gated('n', async () => { started.push(i); }));
  await settle();
  assert.equal(started.length, GATE.burst);
  await advance(1000);
  assert.ok(started.length >= GATE.burst + GATE.perSecond - 1 && started.length <= GATE.burst + GATE.perSecond + 1, `${started.length} after a second`);
  await advance(3000);
  await Promise.all(all);
  assert.deepEqual(started, Array.from({ length: 30 }, (_, i) => i));
});

test('never more than the allowed number at once', async () => {
  const { clock, advance, settle } = handClock();
  const gated = readGates(clock);
  let running = 0;
  let most = 0;
  const release: (() => void)[] = [];
  const all = Array.from({ length: 10 }, () => gated('n', () => new Promise<void>((done) => {
    running += 1;
    most = Math.max(most, running);
    release.push(() => { running -= 1; done(); });
  })));
  await settle();
  assert.equal(running, GATE.atOnce);
  while (release.length > 0) {
    release.shift()!();
    await advance(10);
  }
  await Promise.all(all);
  assert.equal(most, GATE.atOnce);
});

test('a refusal holds back every read of that node, then the refused one is asked again', async () => {
  const { clock, advance, settle } = handClock();
  const gated = readGates(clock);
  let refuse = true;
  const calls: number[] = [];
  const first = gated('n', async () => {
    calls.push(clock.now());
    if (refuse) { refuse = false; throw new Error('too many public reads: slow down'); }
    return 'a';
  });
  await settle();
  const second = gated('n', async () => { calls.push(clock.now()); return 'b'; });
  const other = gated('other', async () => 'c');
  await settle();
  assert.equal(await other, 'c', 'another node is not held back');
  assert.equal(calls.length, 1, 'nothing more goes to the busy node yet');
  await advance(GATE.pauseMs - 10);
  assert.equal(calls.length, 1);
  await advance(2000);
  assert.equal(await first, 'a');
  assert.equal(await second, 'b');
  assert.ok(calls[1] >= GATE.pauseMs);
});

test('any other failure is passed on at once', async () => {
  const gated = readGates(handClock().clock);
  await assert.rejects(gated('n', async () => { throw new Error('unknown method "x"'); }), /unknown method/);
});

test('a node that stays busy is given up on', async () => {
  const { clock, advance } = handClock();
  const gated = readGates(clock);
  let tries = 0;
  const read = gated('n', async () => { tries += 1; throw new Error('the node is busy with public reads: try again'); });
  const failed = assert.rejects(read, /busy with public reads/);
  await advance(120_000);
  await failed;
  assert.equal(tries, GATE.tries);
});

test('a read given up on says "could not find out", never that there is nothing or that the reader may not', async () => {
  // Pages take 'refused' and 'notFound' for the network's answer (IssuePage.access.ts); these are none.
  const answers = ['notFound', 'refused'];
  for (const message of ['too many public reads: slow down', 'the node is busy with public reads: try again']) {
    assert.ok(!answers.includes(errorKind(new Error(message))), message);
  }
  let late: unknown;
  const real = globalThis.setTimeout;
  globalThis.setTimeout = ((run: () => void) => real(run, 0)) as typeof setTimeout;
  try {
    late = await readGates(handClock().clock)('n', () => new Promise(() => {})).catch((err: unknown) => err);
  } finally {
    globalThis.setTimeout = real;
  }
  assert.equal(errorKind(late), 'network');
});

test('tells the node\'s refusals from other errors', () => {
  assert.ok(isBusy(new Error('too many public reads: slow down')));
  assert.ok(isBusy(new Error('the node is busy with public reads: try again')));
  assert.ok(!isBusy(new Error('no such contract')));
});
