// What a list says of a secret vote that has closed, and for how long: the app's own hook, on a clock the test moves.
//   npm run test:council
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { loadStubbed } from '../services/pilot/real/stubbed.testSupport.ts';
import { mount } from './hookRunner.testSupport.ts';

const runner = new URL('./hookRunner.testSupport.ts', import.meta.url).href;
registerHooks({ resolve: (s, c, next) => (s === 'react' ? { url: runner, shortCircuit: true } : next(s, c)) });
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
const MINUTE = 60_000;
// `countDueBy`: 25 hours after the close, which is now.
const countBy: Record<string, string> = { a: new Date(Date.now() + 25 * 60 * MINUTE).toISOString(), seen: '' };

const { useCountPending } = await loadStubbed<typeof import('./useCountPending')>('./useCountPending.ts', import.meta.url, {
  '/store/hooks': { useAppSelector: (f: (s: unknown) => unknown) => f({ communities: { initiativeCountBy: countBy } }) },
  '/useIssueSnapshot': { useIssueSnapshot: () => ({}) },
  '/contracts/secretBallot': { SECRET_BALLOT_PROPERTY: 'secret_ballot' },
  '/contracts/issuePlan': { readBallotSources: () => {} },
});
const pass = async (minutes: number) => {
  mock.timers.tick(minutes * MINUTE + 100);
  await new Promise((r) => setImmediate(r));
};

test('"being counted" is said for ten minutes, then words that are true either way, then nothing (N2)', async () => {
  const row = mount(() => useCountPending('a'));
  assert.equal(row.value, 'counting');
  await pass(9);
  assert.equal(row.value, 'counting');
  await pass(1);
  assert.equal(row.value, 'closed');
  await pass(24 * 60);
  assert.equal(row.value, 'closed');
  await pass(50);
  assert.equal(row.value, null);
  row.unmount();
});

test('nothing is said once a page has read the count, or of a vote with no such time (N2)', () => {
  for (const id of ['seen', 'other']) {
    const row = mount(() => useCountPending(id));
    assert.equal(row.value, null);
    row.unmount();
  }
});
