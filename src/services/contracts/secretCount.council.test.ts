// What the app does around a recount (ballot/tally.ts): how it reads the
// ballots, when it keeps a verdict, and which rolls it refuses.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';
import type * as SecretBallot from './secretBallot.ts';

registerHooks({
  load: (url, context, next) =>
    url.endsWith('semaphore-16.json') ? { format: 'module', shortCircuit: true, source: 'export default {}' } : next(url, context),
});
globalThis.localStorage = memoryStorage();
const nothing = () => { throw new Error('not part of this test'); };

/** The node's limit: a longer page runs out of gas. */
const NODE_LIMIT = 50;
let onLedger: { state: number }[] = [];
let vote: Record<string, unknown> = {};
let pages: { first: number; limit: number }[] = [];
let counted: number[] = [];

const { recountPoll, countHere, readSecretBallot, countPoll } = await loadStubbed<typeof SecretBallot>('./secretBallot.ts', import.meta.url, {
  '/ibc': {
    currentAgent: () => null, deploy: nothing, write: nothing,
    publicRead: async (_host: unknown, _id: string, method: string, { first, limit }: { first: number; limit: number }) => {
      if (method === 'get_vote') return vote;
      pages.push({ first, limit });
      if (limit > NODE_LIMIT) throw new Error('out of gas');
      return onLedger.slice(first - 1, first - 1 + limit);
    },
  },
  '/contractSources': { SECRET_BALLOT: {} },
  '/glokiEngageCommunity': { getBallotPapers: nothing, registerBallotPaper: nothing },
  '/ballot/index': {
    beaconChainOf: () => ({ hash: 'c' }), isHandinKey: () => true, trimBoxUrl: (url: string) => url,
    fetchRoundSignature: async () => 'sig',
    rollOf: (roll: bigint[]) => { if (new Set(roll).size !== roll.length) throw new Error('twice'); return { root: 1n }; },
    castBallotsOf: (page: { state: number }[], first: number) => page.map((b, i) => ({ ...b, number: first + i })),
    // The true totals are 6 and 3.
    recount: async (_p: unknown, ballots: { number: number }[], _s: string, reported: { totals: bigint[] }) => {
      counted = ballots.map((b) => b.number);
      return { agrees: reported.totals.join() === '6,3', ballots: ballots.length };
    },
    countAll: async (_p: unknown, ballots: unknown[]) => ({ totals: [6n, 3n], counted: ballots.length, spoiled: 0 }),
    openBallots: async (_p: unknown, ballots: { number: number }[]) => { counted = ballots.map((b) => b.number); return { openings: [], unreadable: [] }; },
    openValues: nothing,
    pollOf: (id: number, r: object) => ({ id, kind: 'quadratic', labels: ['a', 'b'], credits: 9, min_roll: 3, closes_at: 1, opening_ends_at: 2, timelock: {}, ...r }),
    opensAt: () => 1, assertSafeToSeal: () => undefined,
  },
}, { VITE_BALLOT_NETWORK: JSON.stringify({ chain: {}, boxes: ['https://one.test'] }) });

type State = Parameters<typeof recountPoll>[0];
const link = { contract: `0x${'1'.repeat(64)}`, server: 'https://node.test', agent: `0x${'b'.repeat(40)}`, poll: 1 };
let polls = 0;
/** A finished vote, another one at each call unless `poll` says which. */
const finished = (totals: number[], over: object = {}, poll = ++polls): State => ({
  link: { ...link, poll }, subject: 's', commitments: [1n, 2n, 3n], ballots: ['x'], readAt: 0,
  poll: { id: poll, cast: 3, counted: 3, spoiled: 0, totals, poll: { timelock: {} } }, ...over,
} as unknown as State);
const kept = () => Object.keys(JSON.parse(localStorage.getItem('gloki.ballot.recounts') ?? '{}') as object).length;

beforeEach(() => {
  localStorage.clear();
  onLedger = [{ state: 1 }, { state: 1 }, { state: 1 }];
  pages = [];
});

test('a long vote is read in pages a node answers, in order (H3-1)', async () => {
  onLedger = Array.from({ length: 120 }, () => ({ state: 0 }));
  const inOrder = Array.from({ length: 120 }, (_, i) => i + 1);
  const state = finished([6, 3], { });
  assert.equal((await recountPoll(state)).ballots, 120);
  assert.deepEqual(counted, inOrder);
  assert.deepEqual(pages.map((p) => p.first), [1, 51, 101]);
  assert.equal((await countHere(state)).cast, 120);
  await countPoll(state.link, state.poll!);
  assert.deepEqual(counted, inOrder);
});

test('a verdict is for the totals it was made for: others are counted again (H1-2)', async () => {
  assert.equal((await recountPoll(finished([6, 3], {}, 900))).agrees, true);
  const reads = pages.length;
  assert.equal((await recountPoll(finished([6, 3], {}, 900))).agrees, true);
  assert.equal(pages.length, reads, 'the same result is counted once');
  assert.equal((await recountPoll(finished([3, 6], {}, 900))).agrees, false);
  // Another roll, or other ballots, are another reading too.
  await recountPoll(finished([6, 3], { commitments: [1n, 2n, 4n] }, 900));
  await recountPoll(finished([6, 3], { ballots: ['y'] }, 900));
  assert.equal(pages.length, reads + 3);
});

test('a warning is not kept: the next visit looks again', async () => {
  assert.equal((await recountPoll(finished([3, 6]))).agrees, false);
  assert.equal(kept(), 0);
  await recountPoll(finished([6, 3]));
  assert.equal(kept(), 1);
});

test('ballots opened between the two reads give no verdict, but totals that stay behind the ballots do', async () => {
  const early = () => {
    const state = finished([2, 1]);
    state.poll!.counted = 1;
    return state;
  };
  vote = { subject: 's', commitments: ['1', '2', '3'], ballots: [], poll: { cast: '3', counted: '3', spoiled: '0', totals: ['6', '3'] } };
  await assert.rejects(recountPoll(early()), { name: 'BallotCountMovedOn' });
  vote = { ...vote, poll: { cast: '3', counted: '1', spoiled: '0', totals: ['2', '1'] } };
  assert.equal((await recountPoll(early())).agrees, false);
});

test('a roll with a voter twice is not voted with, and its result is not believed (H2-3)', async () => {
  const poll = { cast: '0', counted: '0', spoiled: '0', totals: ['0', '0'] };
  vote = { subject: 's', commitments: ['1', '2', '3'], ballots: [], poll };
  assert.equal((await readSecretBallot(link, true)).poll?.safe, true);
  vote = { subject: 's', commitments: ['1', '1', '1'], ballots: [], poll };
  assert.equal((await readSecretBallot(link, true)).poll?.safe, false);
  assert.equal((await recountPoll(finished([6, 3], { commitments: [1n, 1n, 1n] }))).agrees, false);
});
