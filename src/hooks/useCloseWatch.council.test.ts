// What a list of issues reads around a vote's closing time, and when: the app's own hook, on a clock the test moves.
//   npm run test:council
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { loadStubbed } from '../services/pilot/real/stubbed.testSupport.ts';
import { mount } from './hookRunner.testSupport.ts';
import { setClockOffset } from '../services/pathway/voteClock.ts';

const runner = new URL('./hookRunner.testSupport.ts', import.meta.url).href;
registerHooks({ resolve: (s, c, next) => (s === 'react' ? { url: runner, shortCircuit: true } : next(s, c)) });
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });

const inSeconds = (s: number) => new Date(Date.now() + s * 1000).toISOString();
const seen = new Set<() => void>();
const globals = globalThis as unknown as Record<string, unknown>;
globals.window = globalThis;
globals.document = {
  visibilityState: 'visible',
  addEventListener: (_: string, f: () => void) => seen.add(f),
  removeEventListener: (_: string, f: () => void) => seen.delete(f),
};
let reads: string[] = [];
const state = { user: { serverUrl: 'https://mine.test', publicKey: '0xme' }, communities: { initiativeCloses: { a: inSeconds(100), b: inSeconds(400) } } };
const { useCloseWatch } = await loadStubbed<{ useCloseWatch: (ids: readonly string[]) => void }>('./useCloseWatch.ts', import.meta.url, {
  '/store/hooks': { useAppDispatch: () => (id: string) => { reads.push(id); }, useAppSelector: (f: (s: unknown) => unknown) => f(state) },
  '/communitiesSlice': { fetchInitiativeStage: ({ initiativeId }: { initiativeId: string }) => initiativeId },
});
const pass = (seconds: number): string[] => {
  reads = [];
  for (let i = 0; i < seconds; i++) mock.timers.tick(1000);
  return reads;
};

test('each vote is read just after its own close, again each minute while it stays, and never once the list is gone', () => {
  const list = mount(() => useCloseWatch(['a', 'b', 'c']));
  assert.deepEqual(pass(101), []);
  assert.deepEqual(pass(2), ['a']);
  assert.deepEqual(pass(61), ['a']);

  // The clock is put right by two minutes and more: what the first reads took for open or closed is read again, all of it.
  reads = [];
  setClockOffset(-10 * 60_000);
  assert.deepEqual(reads, ['a', 'b', 'c']);
  assert.deepEqual(pass(300), []);
  reads = [];
  setClockOffset(0);
  assert.deepEqual(reads, ['a', 'b', 'c']);

  list.unmount();
  assert.equal(seen.size, 0);
  assert.deepEqual(pass(600), []);
  setClockOffset(-10 * 60_000);
  assert.deepEqual(reads, []);
});
