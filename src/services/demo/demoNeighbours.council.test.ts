// An issue started on the demo: nobody has answered it at first, so its text can be edited; a few
// minutes later half the invented members have.   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';
import type { IMethod } from '../interfaces';

globalThis.localStorage = memoryStorage();
const PEOPLE = ['demo-a', 'demo-b', 'demo-c', 'demo-d', 'demo-e'];
const router = await loadStubbed<{
  routeRead(id: string, method: IMethod, caller: string): unknown;
  routeWrite(id: string, method: IMethod, caller: string): unknown;
}>('./demoRouter.ts', import.meta.url, {
  '/fixtures/identity': { getPersona: (id: string) => (PEOPLE.includes(id) ? { id } : undefined) },
  '/demoContracts/community': {
    communityRead: () => Object.fromEntries([...PEOPLE, '0xme'].map((id) => [id, {}])), communityWrite: () => null,
  },
  '/demoBallot': { fillDemoBallot: () => {}, refuseLateBallot: () => {} },
});
const { registerDemoContract } = await import('./demoRegistry.ts');
const { initInitiative } = await import('./demoContracts/initiative.ts');

const ask = (name: string, values: Record<string, unknown> = {}) => ({ name, values }) as IMethod;

test('the demo members answer a new issue after three minutes, once', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 4) });
  registerDemoContract({ id: 'demo-comm-x', name: 'Harbour', contract: 'community_contract.py', createdAt: 0 });
  registerDemoContract({ id: 'demo-init-x', name: 'Buses', contract: 'initiative_contract.py', createdAt: 0 });
  initInitiative('demo-init-x', { title: 'Buses', author: '0xme' });
  router.routeWrite('demo-comm-x', ask('add_collaboration', { collaboration: { id: 'demo-init-x', type: 'initiative' } }), '0xme');
  const part = router.routeRead('demo-init-x', ask('get_stage_contract', { stage_key: 'problemVoteContractId' }), '0xme') as { contractId: string };
  const votes = () => router.routeRead(part.contractId, ask('get_votes'), '0xme') as Record<string, string>;

  router.routeWrite(part.contractId, ask('upvote'), '0xme');
  assert.deepEqual(votes(), { '0xme': 'up' });
  t.mock.timers.tick(3 * 60_000 - 1);
  assert.deepEqual(votes(), { '0xme': 'up' });
  t.mock.timers.tick(1);
  const answered = { '0xme': 'up', 'demo-a': 'up', 'demo-b': 'up', 'demo-c': 'up' };
  assert.deepEqual(votes(), answered);
  router.routeWrite(part.contractId, ask('remove_vote'), 'demo-a');
  t.mock.timers.tick(60 * 60_000);
  assert.deepEqual(Object.keys(votes()).sort(), ['0xme', 'demo-b', 'demo-c']);
});
