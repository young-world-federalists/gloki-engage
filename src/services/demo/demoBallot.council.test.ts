// The demo layer refuses an open ballot after a kept closing time, as the network's adapter does.
//   node --test src/services/demo/demoBallot.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';
import { setClockOffset } from '../pathway/voteClock.ts';
import type { IMethod } from '../interfaces';

globalThis.localStorage = memoryStorage();
type Router = typeof import('./demoRouter.ts');
const { routeRead, routeWrite } = await loadStubbed<Router>('./demoRouter.ts', import.meta.url, {});
const { registerDemoContract } = await import('./demoRegistry.ts');
const { initInitiative } = await import('./demoContracts/initiative.ts');
const { initQV } = await import('./demoContracts/qv.ts');
const ask = (name: string, values: Record<string, unknown> = {}) => ({ name, values }) as unknown as IMethod;

const [ISSUE, BALLOT, ANA, BEN] = ['demo-init-1', 'demo-stage-1', '0xana', '0xben'];
const HOUR = 3600_000;
const iso = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

const issueWith = (close: 'fixed' | 'none') => {
  const row = { name: 'x', createdAt: 0 };
  registerDemoContract({ ...row, id: ISSUE, contract: 'initiative_contract.py' });
  registerDemoContract({ ...row, id: BALLOT, contract: 'qv_contract.py', parentId: ISSUE });
  initInitiative(ISSUE, { author: ANA }, 'vote');
  initQV(BALLOT, ANA, [{ id: 'p0', text: 'A calendar', author: ANA, timestamp: 0 }]);
  const plan = {
    v: 1, mode: 'open', rules: { needsBacker: true, close, resultsAfterVoting: true }, closesAt: close === 'fixed' ? iso(1) : null,
    setAt: iso(0), setBy: ANA, ballot: ['p0'], leftOff: [], changes: [],
  };
  routeWrite(ISSUE, ask('set_property', { key: 'vote_plan', value: JSON.stringify(plan) }), ANA);
};
const vote = (who: string) => routeWrite(BALLOT, ask('allocate', { allocations: { p0: 9 } }), who);
const voters = () => Object.keys(routeRead(BALLOT, ask('get_allocations'), ANA) as object);

test('a ballot before the close is taken; one after it, with no timer in between, is refused as on the network', () => {
  issueWith('fixed');
  setClockOffset(0);
  assert.equal(vote(ANA), null);
  setClockOffset(2 * HOUR);
  assert.throws(() => vote(BEN), { code: 'too-late' });
  assert.deepEqual(voters(), [ANA]);
});

test('a demo vote with no kept closing time takes ballots for as long as it is open', () => {
  issueWith('none');
  setClockOffset(2 * HOUR);
  assert.equal(vote(BEN), null);
  assert.deepEqual(voters(), [BEN]);
});
