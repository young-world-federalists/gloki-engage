// Joining with the key of a link for one person, and without one (real/round.ts).
// The module is the app's own; the node is stood in for.
//   npm run test:pilot
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { coded } from '../../errorText.ts';
import { loadStubbed, memoryStorage } from './stubbed.testSupport.ts';
import type { RoundRef } from '../types.ts';

const ME = `0x${'a'.repeat(40)}`;
const HOST = `0x${'b'.repeat(40)}`;
const KEY = '0123456789abcdef'.repeat(4);
const ref: RoundRef = { server: 'https://node.test', agent: HOST, community: `0x${'c'.repeat(64)}`, round: `0x${'d'.repeat(64)}` };

const nothing = () => { throw new Error('not part of this test'); };
let joins: { key?: string }[] = [];
let made: unknown[][] = [];
/** What the community says to a join. */
let answer: () => void = () => {};
let held = false;
/** Set by a test: taking the ballot paper, in a build with ballot boxes. */
let takePaper: (() => Promise<void>) | null = null;
globalThis.localStorage = memoryStorage();

const { joinRound, makePersonalInvite } = await loadStubbed<{
  joinRound(ref: RoundRef, key?: string): Promise<void>;
  makePersonalInvite(ref: RoundRef): Promise<string>;
}>('./round.ts', import.meta.url, {
  '/store': { store: { getState: () => ({ user: { publicKey: ME, serverUrl: 'https://mine.test' } }) } },
  '/ibc': {
    currentAgent: () => ME, join: nothing, read: async () => false,
    myContracts: async () => (held ? [{ id: ref.community }] : []),
  },
  '/contractSources': { DIGITAL_AGENT: {}, COMMUNITY: {} },
  '/contractHosts': { hostedContract: nothing },
  '/glokiEngageCommunity': {
    NO_BALLOT_PAPERS: '', answersVisitors: async () => false, communityAccess: nothing, getBallotPapers: nothing,
    getCommunityDetails: nothing, getCommunityMembers: nothing, getInitiativeRefs: nothing, isGlokiEngageCommunityContract: () => true,
    joinCommunity: async (args: { key?: string }) => { joins.push(args); answer(); }, letIn: nothing,
    makeInvitation: (...args: unknown[]) => { made.push(args); return Promise.resolve(KEY); },
  },
  '/glokiEngageInitiative': { createInitiativeOnChain: nothing, registerInitiativeHost: nothing },
  '/secretBallot': { ensureBallotPaper: () => takePaper!(), paperPlace: nothing, readPapers: nothing, secretVoteAvailable: () => takePaper !== null, takeBallotPaper: nothing },
  '/openSecretVotes': { secretVoteOpenIn: nothing },
  '/digitalAgentContract': { findDigitalAgentContract: () => ({ id: '0xprofile' }), readDigitalAgentProfile: nothing },
  '/joinRequest': { agentInRequest: nothing },
});

beforeEach(() => { joins = []; made = []; held = false; takePaper = null; answer = () => {}; localStorage.clear(); });

test('a key reaches the join, and no key reaches it as none', async () => {
  await joinRound(ref, KEY);
  await joinRound(ref);
  assert.deepEqual(joins.map((j) => j.key ?? ''), [KEY, '']);
});

test('a link that is used or too old ends as asking to join, and the key stands in no error and no storage', async () => {
  answer = () => { throw new Error('The join was refused by the community'); };
  await assert.rejects(joinRound(ref, KEY), (err: Error & { code?: string }) => {
    assert.match(`${err.name} ${err.code ?? ''} ${err.message}`, /not-let-in/);
    assert.ok(!`${err.stack} ${JSON.stringify(err)}`.includes(KEY));
    return true;
  });
  const kept = Object.values(Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [i, localStorage.getItem(localStorage.key(i)!)])));
  assert.ok(kept.length > 0, 'the ask is remembered');
  assert.ok(!kept.join().includes(KEY));
});

test('making a link asks the community at once, in the same turn as the tap', () => {
  void makePersonalInvite(ref);
  assert.equal(made.length, 1, 'or the browser blocks the passkey window');
  assert.equal(made[0][0], ref.community);
});

test('approved with another account: the window is not opened again by itself, and the error says so', async () => {
  const other = () => { throw coded('approved with another account', 'other-account'); };
  held = true;
  answer = other;
  await assert.rejects(joinRound(ref), /^Error: pilot\/other-account:/);
  assert.equal(joins.length, 1);
  answer = () => {};
  let asked = 0;
  takePaper = async () => { asked++; other(); };
  await assert.rejects(joinRound(ref), /^Error: pilot\/other-account:/);
  assert.equal(asked, 1);
});

test('an answer that got lost while joining: nothing is sent again by itself, and the error says that nobody knows', async () => {
  const lost = () => { throw coded('no answer from the node', 'no-answer'); };
  held = true;
  answer = lost;
  await assert.rejects(joinRound(ref), /^Error: pilot\/no-answer:/);
  assert.equal(joins.length, 1);
  answer = () => {};
  let asked = 0;
  takePaper = async () => { asked++; lost(); };
  await assert.rejects(joinRound(ref), /^Error: pilot\/no-answer:/);
  assert.equal(asked, 1);
});
