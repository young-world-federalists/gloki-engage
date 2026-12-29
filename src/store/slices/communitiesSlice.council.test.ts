// The lists' reads as the store keeps them: a slow answer never undoes a newer one, and
// an issue two communities list is read where it was listed first.
//   node --test src/store/slices/communitiesSlice.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureStore } from '@reduxjs/toolkit';
import { loadStubbed } from '../../services/pilot/real/stubbed.testSupport.ts';

type Answer = (value: unknown) => void;
/** Reads that wait for the test, by method, in the order they were asked. */
let waiting: { name: string; answer: Answer; fail: () => void }[] = [];
let lists: Record<string, { address: string; agent: string; contract: string; at: number }[]> = {};
let listReads = 0;
const hosts: Record<string, string> = {};

const nothing = () => undefined;
const slice = await loadStubbed<typeof import('./communitiesSlice')>('./communitiesSlice.ts', import.meta.url, {
  '/contracts/community': { getPartners: nothing, getAllPeople: nothing, getProperties: nothing, getCollaborations: nothing, getActiveMembers: nothing },
  '/services/api': {
    contractRead: ({ contractId, method }: { contractId: string; method: { name: string } }) => {
      if (method.name === 'get_details') return Promise.resolve({ description: `from ${hosts[contractId]}`, createdAt: 0 });
      if (method.name === 'get_roles') return Promise.resolve({ author: 'x', coAuthors: [] });
      return new Promise((yes, no) => waiting.push({ name: method.name, answer: yes, fail: () => no(new Error('down')) }));
    },
  },
  '/contracts/gloki': { getProfile: nothing },
  '/glokiEngageCommunity': {
    getCommunityDetails: nothing, getCommunityMembers: nothing, isGlokiEngageCommunityContract: () => true,
    getInitiativeRefs: async (id: string) => { listReads += 1; await new Promise((r) => setTimeout(r, 5)); return lists[id]; },
  },
  '/glokiEngageInitiative': { registerInitiativeHost: (id: string, address: string) => { hosts[id] = address; } },
  '/digitalAgentContract': { readDigitalAgentProfile: nothing },
  '/dataMode': { isDemoDataMode: () => false },
  '/safePhoto': { safePhoto: nothing },
  '/people/pointers': { rememberPerson: nothing },
});

const newStore = () => configureStore({
  reducer: { communities: slice.default, user: () => ({ contracts: [{ id: 'c1' }, { id: 'c2' }] }) },
});
const who = { serverUrl: 'https://node.test', publicKey: 'me' };

test('an older read of a step that answers last does not undo the newer one', async () => {
  const store = newStore();
  const ask = () => store.dispatch(slice.fetchInitiativeStage({ ...who, initiativeId: 'i' }));
  const held = () => store.getState().communities.initiativeStages.i;
  waiting = [];
  const old = ask();
  const [oldStage, oldProperties] = waiting;
  const fresh = ask();
  const [, , stage, properties] = waiting;
  stage.answer('proposals');
  properties.answer({});
  await fresh;
  assert.equal(held(), 'proposals');
  oldStage.answer('problem');
  oldProperties.answer({ pilot_round: '{}' });
  await old;
  assert.equal(held(), 'proposals');
  assert.equal(store.getState().communities.initiativeRounds.i, false);
});

test('a newer read that failed does not throw away the older answer', async () => {
  const store = newStore();
  waiting = [];
  const old = store.dispatch(slice.fetchInitiativeStage({ ...who, initiativeId: 'i' }));
  const fresh = store.dispatch(slice.fetchInitiativeStage({ ...who, initiativeId: 'i' }));
  waiting[2].fail();
  waiting[3].fail();
  await fresh;
  assert.equal(store.getState().communities.initiativeStages.i, '_unknown');
  waiting[0].answer('vote');
  waiting[1].answer({});
  await old;
  assert.equal(store.getState().communities.initiativeStages.i, 'vote');
});

test('a burst of a community\'s events makes two reads of its list, and the last answer stays', async () => {
  const store = newStore();
  listReads = 0;
  const issue = (n: number) => ({ address: 'https://a.test', agent: 'a', contract: `i${n}`, at: n });
  lists = { c1: [issue(1)] };
  const ask = () => store.dispatch(slice.fetchCollaborations({ ...who, contractId: 'c1' }));
  const all = [ask()];
  lists = { c1: [issue(1), issue(2)] };
  for (let i = 0; i < 5; i++) all.push(ask());
  await Promise.all(all);
  assert.equal(listReads, 2);
  assert.deepEqual(store.getState().communities.communityCollaborations.c1.map((c) => c.id), ['i1', 'i2']);
});

test('an issue listed again in a second community goes on being read where the first says', async () => {
  const store = newStore();
  lists = {
    c1: [{ address: 'https://starter.test', agent: 'a', contract: 'twice', at: 100 }],
    c2: [{ address: 'https://other.test', agent: 'b', contract: 'twice', at: 200 }],
  };
  const read = (contractId: string) => store.dispatch(slice.fetchCollaborations({ ...who, contractId }));
  await read('c2');
  await read('c1');
  await read('c2');
  assert.equal(hosts.twice, 'https://starter.test');
  const { communityCollaborations: held } = store.getState().communities;
  assert.deepEqual([held.c1[0].listedAt, held.c2[0].listedAt], [100, 200]);
});
