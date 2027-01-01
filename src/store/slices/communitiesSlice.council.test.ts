// A community's list of issues when an issue's own node is away: counted, never silently dropped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configureStore } from '@reduxjs/toolkit';
import { loadStubbed, memoryStorage } from '../../services/pilot/real/stubbed.testSupport.ts';
import { coded } from '../../services/errorText.ts';

(globalThis as { localStorage?: Storage }).localStorage = memoryStorage();

const COMMUNITY = `0x${'a'.repeat(64)}`;
const NEAR = `0x${'b'.repeat(64)}`;
const FAR = `0x${'c'.repeat(64)}`;
const AUTHOR = `0x${'d'.repeat(40)}`;
const KIND = 'GlokiEngageCommunity.sol:GlokiEngageCommunity';

let away: string[] = [];
let votes: { close: string; closesAt: string } | null = null;
let listFails = false;
const unreachable = () => coded('Failed to fetch', 'unreachable');
const read = async (contract: string, method: string): Promise<unknown> => {
  if (contract === COMMUNITY) {
    if (listFails) throw unreachable();
    if (method === 'get_access') return [false, `0x${'0'.repeat(64)}`];
    return [NEAR, FAR].map((contract_id) => ({ node: 'https://author.test', agent: AUTHOR, contract_id }));
  }
  if (away.includes(contract)) throw unreachable();
  const plan = votes && JSON.stringify({
    v: 1, mode: 'open', rules: { needsBacker: true, close: votes.close, resultsAfterVoting: true }, closesAt: votes.closesAt,
    setAt: new Date().toISOString(), setBy: AUTHOR, ballot: ['1', '2'], leftOff: [], changes: [],
  });
  if (plan) return { details: { description: 'Title', createdAt: 1 }, stage: 'vote', roles: { author: AUTHOR, coAuthors: [] }, up: 0, down: 0, properties: [{ key: 'vote_plan', value: plan }] };
  return { details: { description: 'Title', createdAt: 1 }, stage: 'problem', roles: { author: AUTHOR, coAuthors: [] }, up: 0, down: 0, properties: [] };
};
const never = () => { throw new Error('not expected here'); };
const slice = await loadStubbed<typeof import('./communitiesSlice.ts')>('./communitiesSlice.ts', import.meta.url, {
  '/ibc': {
    read, publicRead: never, write: never, deploy: never, join: never, leave: never, currentAgent: () => AUTHOR, writesSeen: () => 0,
    myContracts: async () => [],
  },
  '/contractSources': { DIGITAL_AGENT: {}, COMMUNITY: {}, COMMUNITY_BEFORE: {}, INITIATIVE: {} },
  '/onWrite': { afterIssueWrite: never },
  '/pointers': { rememberPerson: never },
  '/digitalAgentContract': { readDigitalAgentProfile: never, findDigitalAgentContract: never },
  '/secretBallot': {
    SECRET_BALLOT_PROPERTY: 's', SECRET_VOTE_NOT_COUNTED: 'x', issueBallotLink: () => 'open', issuePoll: never, myBallot: never, myChoices: never,
    rememberIssueBallot: never, readSecretBallot: never, resultsAreOut: never, secretVoteAvailable: () => false, wentUncounted: never,
  },
  '/mockApi': {
    ensureDefaultDemoCommunity: never, mockContractRead: never, mockContractWrite: never, mockDeployAny: never,
    mockJoinContract: never, mergeDemoContracts: never,
  },
});

const user = { contracts: [{ id: COMMUNITY, contract: KIND }] };
const store = configureStore({ reducer: { communities: slice.default, user: () => user } });
const load = async () => {
  // Readers of one moment share an answer, a failure too (COMBINED_SHARE_MS).
  await new Promise((resolve) => setTimeout(resolve, 320));
  await store.dispatch(slice.fetchCollaborations({ serverUrl: 'https://n', publicKey: AUTHOR, contractId: COMMUNITY }) as never);
  const s = store.getState().communities;
  return { ids: s.communityCollaborations[COMMUNITY]?.map((c) => c.id), away: s.collaborationsMissing[COMMUNITY]?.length, loading: s.collaborationsLoading[COMMUNITY] };
};

test('a list that did not arrive is neither empty nor still loading', async () => {
  listFails = true;
  assert.deepEqual(await load(), { ids: undefined, away: undefined, loading: false });
  listFails = false;
});

test('an issue that does not answer is counted, until it answers', async () => {
  away = [NEAR, FAR];
  assert.deepEqual(await load(), { ids: [], away: 2, loading: false });
  away = [FAR];
  assert.deepEqual(await load(), { ids: [NEAR], away: 1, loading: false });
  away = [];
  assert.deepEqual(await load(), { ids: [NEAR, FAR], away: 0, loading: false });
});

test('an issue already shown keeps its card when it does not answer, and is not counted', async () => {
  away = [FAR];
  assert.deepEqual(await load(), { ids: [NEAR, FAR], away: 0, loading: false });
});

test('lists sort by any closing time, and watch only one at which the result shows by itself', async () => {
  const closesAt = new Date(Date.now() + 86_400_000).toISOString();
  const held = async () => {
    await new Promise((resolve) => setTimeout(resolve, 320));
    await store.dispatch(slice.fetchInitiativeStage({ serverUrl: 'https://n', publicKey: AUTHOR, initiativeId: NEAR }) as never);
    const s = store.getState().communities;
    return [s.initiativeStages[NEAR], s.initiativeCloses[NEAR], s.initiativeVoteEnds[NEAR]];
  };
  votes = { close: 'fixed', closesAt };
  assert.deepEqual(await held(), ['vote', closesAt, closesAt]);
  // Only planned: read each minute after it, it would be read for ever.
  votes = { close: 'advisory', closesAt };
  assert.deepEqual(await held(), ['vote', undefined, closesAt]);
  votes = null;
  assert.deepEqual(await held(), ['problem', undefined, undefined]);
});
