// Which rounds a person is in (real/round.ts), and what is said when a node
// does not answer: a round that could not be read is not "no round".
// The module is the app's own; the nodes are stood in for.
//   npm run test:pilot
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultSettings } from '../rules.ts';
import type { RoundSummary } from '../types.ts';
import { loadStubbed, memoryStorage } from './stubbed.testSupport.ts';

const ORGANIZER = `0x${'b'.repeat(40)}`;
const settings = JSON.stringify(defaultSettings(new Date(Date.now() + 86400_000).toISOString(), new Date(Date.now() + 3 * 86400_000).toISOString()));
const AWAY = 'Failed to fetch';
const CLOCK = 'query expired, or its time is wrong: check the clock';
/** As services/ibc.ts throws it: one turned away for the device's clock carries a code. */
const thrown = (message: string) => Object.assign(new Error(message), message === CLOCK ? { code: 'clock' } : {});

const nothing = () => { throw new Error('not part of this test'); };
/** Each community's issues by id: a round, an ordinary issue, or the error its node gives. A string in place of the issues is the community's own error. */
let communities: Record<string, Record<string, 'round' | 'issue' | { error: string }> | string> = {};
const issuesOf = (community: string) => {
  const issues = communities[community];
  if (typeof issues === 'string') throw thrown(issues);
  return issues;
};
globalThis.localStorage = memoryStorage();
console.warn = () => {};

const { listRounds } = await loadStubbed<{ listRounds(community: string): Promise<RoundSummary[]> }>('./round.ts', import.meta.url, {
  '/store': { store: { getState: () => ({ user: {} }) } },
  '/ibc': {
    currentAgent: () => `0x${'a'.repeat(40)}`, join: nothing, read: nothing,
    myContracts: async () => Object.keys(communities).map((id) => ({ id, contract: 'community' })),
  },
  '/contractSources': { DIGITAL_AGENT: {}, COMMUNITY: {} },
  '/contractHosts': {
    hostedContract: (id: string) => ({
      read: async ({ name }: { name: string }) => {
        const issue = Object.values(communities).map((c) => (typeof c === 'string' ? undefined : c[id])).find(Boolean)!;
        if (typeof issue === 'object') throw thrown(issue.error);
        if (name === 'get_details') return { description: id, author: ORGANIZER };
        return name === 'get_properties' && issue === 'round' ? { pilot_round: settings } : {};
      },
    }),
  },
  '/glokiEngageCommunity': {
    NO_BALLOT_PAPERS: '', answersVisitors: nothing, communityAccess: nothing, getBallotPapers: nothing,
    getCommunityDetails: async ({ contractId }: { contractId: string }) => ({ name: contractId }), getCommunityMembers: nothing,
    getInitiativeRefs: async (community: string) => Object.keys(issuesOf(community)).map((contract) => ({ address: 'https://node.test', agent: ORGANIZER, contract })),
    isGlokiEngageCommunityContract: () => true, joinCommunity: nothing, letIn: nothing, makeInvitation: nothing,
  },
  '/glokiEngageInitiative': { createInitiativeOnChain: nothing, registerInitiativeHost: () => {} },
  '/secretBallot': { ensureBallotPaper: nothing, paperPlace: nothing, readPapers: nothing, secretVoteAvailable: () => false, takeBallotPaper: nothing },
  '/openSecretVotes': { secretVoteOpenIn: nothing },
  '/digitalAgentContract': { findDigitalAgentContract: nothing, readDigitalAgentProfile: nothing },
  '/joinRequest': { agentInRequest: nothing },
});

const titles = async (community = '') => (await listRounds(community)).map((r) => r.title);
beforeEach(() => { communities = {}; });

test('a person with no community, and one whose communities hold no round, are in no round', async () => {
  assert.deepEqual(await titles(), []);
  communities = { one: {}, two: { plain: 'issue' } };
  assert.deepEqual(await titles(), []);
  assert.deepEqual(await titles('two'), []);
});

test('when the organizer’s node does not answer, the rounds could not be read', async () => {
  communities = { one: { ours: { error: AWAY }, plain: 'issue' } };
  await assert.rejects(titles(), /^Error: pilot\/unreachable:/);
  await assert.rejects(titles('one'), /^Error: pilot\/unreachable:/);
});

test('when a community does not answer and the others hold no round, they could not be read either', async () => {
  communities = { one: AWAY, two: {} };
  await assert.rejects(titles(), /^Error: pilot\/unreachable:/);
});

test('a wrong clock on this device is named, not a server that does not answer', async () => {
  communities = { one: AWAY, two: CLOCK };
  await assert.rejects(titles(), /^Error: pilot\/clock:/);
  await assert.rejects(titles('two'), /^Error: pilot\/clock:/);
  communities = { one: { ours: { error: CLOCK } } };
  await assert.rejects(titles(), /^Error: pilot\/clock:/);
});

test('what was found is shown, whatever else did not answer', async () => {
  communities = { one: AWAY, two: { ours: 'round', other: { error: AWAY } } };
  assert.deepEqual(await titles(), ['ours']);
  assert.deepEqual(await titles('two'), ['ours']);
});

test('an issue that is gone, and a community that has let the person go, are answers', async () => {
  communities = { one: { old: { error: 'no such contract' } }, two: 'members only' };
  assert.deepEqual(await titles(), []);
});
