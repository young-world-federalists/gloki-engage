// What an error of the network layer becomes for the pilot's screens
// (real/round.ts, `coded`): by its code first, then by its words. A lost
// answer must not read as "try again": a second press can post twice.
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coded as thrown } from '../../errorText.ts';
import { errorCode, errorText, isUnsure } from '../../../components/pilot/shared/errorText.ts';
import { loadStubbed, memoryStorage } from './stubbed.testSupport.ts';

globalThis.localStorage = memoryStorage();
const nothing = () => { throw new Error('not part of this test'); };
const { coded } = await loadStubbed<{ coded<T>(work: () => Promise<T>): Promise<T> }>('./round.ts', import.meta.url, {
  '/store': { store: { getState: () => ({ user: {} }) } },
  '/ibc': { currentAgent: nothing, join: nothing, read: nothing, myContracts: nothing },
  '/contractSources': { DIGITAL_AGENT: {}, COMMUNITY: {} },
  '/contractHosts': { hostedContract: nothing },
  '/glokiEngageCommunity': {
    NO_BALLOT_PAPERS: '', answersVisitors: nothing, communityAccess: nothing, getBallotPapers: nothing, getCommunityDetails: nothing,
    getCommunityMembers: nothing, getInitiativeRefs: nothing, isGlokiEngageCommunityContract: nothing, joinCommunity: nothing, letIn: nothing, makeInvitation: nothing,
  },
  '/glokiEngageInitiative': { createInitiativeOnChain: nothing, registerInitiativeHost: nothing },
  '/secretBallot': { ensureBallotPaper: nothing, paperPlace: nothing, readPapers: nothing, secretVoteAvailable: nothing, takeBallotPaper: nothing },
  '/openSecretVotes': { secretVoteOpenIn: nothing },
  '/digitalAgentContract': { findDigitalAgentContract: nothing, readDigitalAgentProfile: nothing },
  '/joinRequest': { agentInRequest: nothing },
});

const leaves = async (err: Error): Promise<Error> => {
  const out = await coded(() => Promise.reject(err)).then(() => null, (e: Error) => e);
  assert.ok(out);
  return out;
};
const english = ((_key: string, words: string) => words) as unknown as Parameters<typeof errorText>[0];

const FROM_IBC = [
  ['no-answer', 'no answer from the node'],
  ['other-account', 'approved with another account'],
  ['unreachable', 'The node could not be reached in time; nothing was sent'],
  ['clock', 'query expired, or its time is wrong: check the clock'],
] as const;

for (const [code, message] of FROM_IBC) {
  test(`${code} keeps its code, also inside another error, and the original as its cause`, async () => {
    const original = thrown(message, code);
    const out = await leaves(original);
    assert.equal(errorCode(out), code);
    assert.equal(out.cause, original);
    assert.equal(errorCode(await leaves(new Error('it failed', { cause: new Error('again', { cause: original }) }))), code);
  });
}

test('an error without such a code still goes by its words, and one the pilot named stays as it is', async () => {
  assert.equal(errorCode(await leaves(new Error('Solutions are closed'))), 'writing-closed');
  assert.equal(errorCode(await leaves(thrown('Solutions are closed', 'refused'))), 'writing-closed');
  assert.equal(errorCode(await leaves(new Error('something else'))), 'failed');
  const named = new Error('pilot/no-paper: x', { cause: thrown('no answer from the node', 'no-answer') });
  assert.equal(await leaves(named), named);
});

test('each of them has a sentence of its own; after a lost answer it says to look, not to try again at once', () => {
  const said = (code: string) => errorText(english, `pilot/${code}: x`);
  const texts = ['failed', ...FROM_IBC.map(([code]) => code)].map(said);
  assert.equal(new Set(texts).size, texts.length);
  assert.match(said('no-answer'), /do not know if it went through\. Load the page again and look before/);
  assert.match(said('other-account'), /different account.*nothing was done for this account/);
  assert.match(said('clock'), /date or time on this device.*automatic/);
  assert.doesNotMatch(said('clock'), /connection/);
  assert.equal(isUnsure('pilot/clock: x'), false);
  assert.equal(isUnsure('pilot/no-answer: x'), true);
  assert.equal(isUnsure('pilot/unreachable: x'), false);
});
