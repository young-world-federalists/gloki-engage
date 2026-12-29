// The lists' reads as the store keeps them: a slow answer never undoes a newer one, and
// an issue two communities list is read where it was listed first.
//   node --test src/store/slices/communitiesSlice.races.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureStore } from '@reduxjs/toolkit';
import { oncePerIssue } from '../../services/contracts/issueListing.ts';
import { loadStubbed, memoryStorage } from '../../services/pilot/real/stubbed.testSupport.ts';

globalThis.localStorage = memoryStorage();

type Answer = (value: unknown) => void;
/** Reads that wait for the test, by method, in the order they were asked. */
let waiting: { name: string; answer: Answer; fail: () => void }[] = [];
let lists: Record<string, { address: string; agent: string; contract: string; at: number }[]> = {};
let listReads = 0;
/** Where the app's own registry (glokiEngageInitiative.ts) sends each issue's calls. */
const hosted = new Map<string, { read(method: { name: string }): Promise<unknown> }>();
/** Nodes that do not hold the issue they are named for. */
const empty = ['https://other.test'];
const asked: string[] = [];

const nothing = () => undefined;
const slice = await loadStubbed<typeof import('./communitiesSlice')>('./communitiesSlice.ts', import.meta.url, {
  '/contracts/community': { getPartners: nothing, getAllPeople: nothing, getProperties: nothing, getCollaborations: nothing, getActiveMembers: nothing },
  '/services/api': {
    contractRead: ({ contractId, method }: { contractId: string; method: { name: string } }) => {
      if (method.name === 'get_details' || method.name === 'get_roles') return hosted.get(contractId)!.read(method);
      return new Promise((yes, no) => waiting.push({ name: method.name, answer: yes, fail: () => no(new Error('down')) }));
    },
  },
  '/contracts/gloki': { getProfile: nothing },
  '/glokiEngageCommunity': {
    getCommunityDetails: nothing, getCommunityMembers: nothing, isGlokiEngageCommunityContract: () => true, finishSetUpQuietly: nothing,
    NO_PASS: 'none', addInitiative: nothing, communityAccess: nothing, expectIssue: nothing, issuePass: async () => 'none',
    listedHost: (community: string, id: string) => {
      const ref = lists[community]?.find((r) => r.contract === id);
      return ref ? { server: ref.address, agent: ref.agent } : null;
    },
    getInitiativeRefs: async (id: string) => { listReads += 1; await new Promise((r) => setTimeout(r, 5)); return lists[id]; },
  },
  '/contractHosts': { registerHostedContract: (id: string, contract: never) => void hosted.set(id, contract) },
  '/contractSources': { INITIATIVE: {} },
  '/ibc': {
    currentAgent: () => 'me', deploy: nothing, write: nothing, writesSeen: () => 0,
    read: async (_id: string, _method: string, _values: unknown, { host }: { host: { server: string } }) => {
      asked.push(host.server);
      if (empty.includes(host.server)) throw new Error('no such contract');
      return { details: { description: `from ${host.server}`, createdAt: 0 }, stage: 'problem', roles: { author: 'x', coAuthors: [] }, up: 0, down: 0, properties: [] };
    },
  },
  '/push/onWrite': { afterIssueWrite: nothing },
  '/secretBallot': {
    SECRET_BALLOT_PROPERTY: 'secret_ballot', SECRET_VOTE_NOT_COUNTED: '', issueBallotLink: nothing, issuePoll: nothing, myBallot: nothing, myChoices: nothing,
    rememberIssueBallot: nothing, readSecretBallot: nothing, resultsAreOut: nothing, secretVoteAvailable: () => false, wentUncounted: nothing,
  },
  '/digitalAgentContract': { readDigitalAgentProfile: nothing, findDigitalAgentContract: nothing },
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

for (const [order, issue] of [[['c1', 'c2', 'c1'], 'twice'], [['c2', 'c1', 'c2'], 'again']] as const) {
  test(`an issue listed again at a node that does not hold it loads from the first listing, read ${order.join(', ')}`, async () => {
    const store = newStore();
    lists = {
      c1: [{ address: 'https://starter.test', agent: 'a', contract: issue, at: 100 }],
      c2: [{ address: 'https://other.test', agent: 'b', contract: issue, at: 200 }],
    };
    for (const contractId of order) await store.dispatch(slice.fetchCollaborations({ ...who, contractId }));
    const { communityCollaborations: held } = store.getState().communities;
    assert.deepEqual(held.c1.map((c) => [c.title, c.hostServer, c.listedAt]), [['from https://starter.test', 'https://starter.test', 100]]);
    assert.deepEqual(oncePerIssue([...held.c2.map((c) => ({ ...c, communityId: 'c2' })), ...held.c1.map((c) => ({ ...c, communityId: 'c1' }))])
      .map((c) => c.communityId), ['c1']);
    asked.length = 0;
    await hosted.get(issue)!.read({ name: 'get_role_of' });
    assert.deepEqual([...new Set(asked)], ['https://starter.test']);
  });
}
