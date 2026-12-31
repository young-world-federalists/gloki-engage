// A limit on silence, for an answer that arrives slowly (ibc.ts, the list of contracts).
// Run: npm run test:council
import test from 'node:test';
import assert from 'node:assert/strict';
import { textAsItArrives, withIdleLimit } from './idleLimit.ts';

const sleep = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));

/** A response whose body comes in `parts`, one every `everyMs`. */
function trickle(parts: string[], everyMs: number): Response {
  const bytes = new TextEncoder();
  let at = 0;
  return new Response(new ReadableStream<Uint8Array>({
    async pull(out) {
      await sleep(everyMs);
      if (at < parts.length) out.enqueue(bytes.encode(parts[at++]));
      else out.close();
    },
  }));
}

test('an answer in time passes through, a refusal too', async () => {
  assert.equal(await withIdleLimit(async () => 7, 50), 7);
  await assert.rejects(withIdleLimit(async () => { throw new Error('no'); }, 50), /^Error: no$/);
  await assert.rejects(withIdleLimit(() => { throw new Error('at once'); }, 50), /^Error: at once$/);
});

test('silence for the whole limit ends in "timed out", and the work is told to stop', async () => {
  let signal: AbortSignal | null = null;
  await assert.rejects(withIdleLimit((_heard, s) => { signal = s; return new Promise(() => {}); }, 20), /timed out/);
  assert.equal(signal!.aborted, true);
});

test('an answer that keeps arriving is never cut off, however long it takes in all', async () => {
  // Ten parts 15 ms apart: 150 ms in all, against a limit of 40 ms of silence.
  const parts = Array.from({ length: 10 }, (_, i) => `"${i}",`);
  const text = await withIdleLimit(
    (heard) => textAsItArrives(trickle(parts, 15), heard),
    40,
  );
  assert.equal(text, parts.join(''));
});

test('an answer that starts, then falls silent, is cut off with the words the caller chose', async () => {
  let arrived = 0;
  let signal: AbortSignal | null = null;
  const work = withIdleLimit(
    async (heard, s) => {
      signal = s;
      heard();
      arrived += 1;
      await sleep(10);
      heard();
      arrived += 1;
      return new Promise<string>(() => {});
    },
    30,
    () => new Error(arrived > 0 ? 'stopped on the way' : 'never started'),
  );
  await assert.rejects(work, /^Error: stopped on the way$/);
  assert.equal(arrived, 2);
  assert.equal(signal!.aborted, true);
});

test('textAsItArrives tells the size of each part, and joins letters split between parts', async () => {
  const sizes: number[] = [];
  const word = new TextEncoder().encode('nœud');
  const res = new Response(new ReadableStream<Uint8Array>({
    start(out) {
      out.enqueue(word.slice(0, 2)); // "n" and half of "œ"
      out.enqueue(word.slice(2));
      out.close();
    },
  }));
  assert.equal(await textAsItArrives(res, (n) => sizes.push(n)), 'nœud');
  assert.deepEqual(sizes, [2, word.length - 2]);
});
