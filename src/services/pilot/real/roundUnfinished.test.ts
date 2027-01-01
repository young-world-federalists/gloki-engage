// A new round whose rules were sent and whose answer got lost (real/round.ts,
// `createRound`): the rules are looked for before the round is called unfinished.
//   npm run test:pilot
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { coded } from '../../errorText.ts';
import { defaultSettings } from '../rules.ts';
import type { NewRound, RoundRef } from '../types.ts';
import { loadStubbed, memoryStorage } from './stubbed.testSupport.ts';

const ME = `0x${'a'.repeat(40)}`;
const COMMUNITY = 'community';
const settings = defaultSettings(new Date(Date.now() + 86400_000).toISOString(), new Date(Date.now() + 3 * 86400_000).toISOString());
const input: NewRound = { community: COMMUNITY, title: 'What now?', brief: '', settings };
const nothing = () => { throw new Error('not part of this test'); };
let stored: Record<string, string> = {};
let reads = 0;
/** What becomes of the rules when they are sent. */
let send: (value: string) => void = () => {};
globalThis.localStorage = memoryStorage();

const { createRound } = await loadStubbed<{ createRound(input: NewRound): Promise<RoundRef> }>('./round.ts', import.meta.url, {
  '/store': { store: { getState: () => ({ user: { serverUrl: 'https://node.test' } }) } },
  '/ibc': { currentAgent: () => ME, join: nothing, read: async () => true, myContracts: nothing },
  '/contractSources': { DIGITAL_AGENT: {}, COMMUNITY: {} },
  '/contractHosts': {
    hostedContract: () => ({
      read: async ({ name }: { name: string }) => {
        if (name === 'get_details') return { description: 'What now?', author: ME };
        if (name !== 'get_properties') return {};
        reads++;
        return stored;
      },
      write: async ({ values }: { values: { value: string } }) => send(values.value),
    }),
  },
  '/glokiEngageCommunity': {
    NO_BALLOT_PAPERS: '', answersVisitors: nothing, communityAccess: async () => ({ membersOnly: true }), getBallotPapers: nothing, getCommunityDetails: nothing,
    getCommunityMembers: nothing, getInitiativeRefs: async () => [{ address: 'https://node.test', agent: ME, contract: 'issue' }],
    isGlokiEngageCommunityContract: nothing, joinCommunity: nothing, letIn: nothing, makeInvitation: nothing,
  },
  '/glokiEngageInitiative': { createInitiativeOnChain: async () => 'issue', registerInitiativeHost: () => {} },
  '/secretBallot': { ensureBallotPaper: nothing, paperPlace: nothing, readPapers: nothing, secretVoteAvailable: nothing, takeBallotPaper: nothing },
  '/openSecretVotes': { secretVoteOpenIn: nothing },
  '/digitalAgentContract': { findDigitalAgentContract: nothing, readDigitalAgentProfile: nothing },
  '/joinRequest': { agentInRequest: nothing },
});

beforeEach(() => { stored = {}; reads = 0; });

test('rules that landed although their answer got lost make the round', async () => {
  send = (value) => { stored = { pilot_round: value }; throw coded('no answer from the node', 'no-answer'); };
  assert.equal((await createRound(input)).round, 'issue');
});

test('rules that were refused leave the round unfinished, and nothing is looked for', async () => {
  send = () => { throw coded('refused', 'refused'); };
  await assert.rejects(createRound(input), (err: Error & { ref?: RoundRef }) => /^pilot\/round-unfinished:/.test(err.message) && err.ref?.round === 'issue');
  assert.equal(reads, 0);
});

test('rules that do not show leave it unfinished too, with its address', async () => {
  send = () => { throw coded('no answer from the node', 'no-answer'); };
  await assert.rejects(createRound(input), (err: Error & { ref?: RoundRef }) => /^pilot\/round-unfinished:/.test(err.message) && err.ref?.round === 'issue');
  assert.ok(reads > 1);
});
