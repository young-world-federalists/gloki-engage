// What the organizer's node sees of a member's page while voting is open
// (CLAUDE.md, "Pilot round"): the same reads of the vote whether or not the
// member has voted, but for a short quiet right after Send. The module
// (twoBallots.ts) is the app's own; the network and the ballot code are
// replaced and written down.
//   npm run test:pilot
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { labelFor, defaultSettings } from '../rules.ts';
import type { RoundRef, SendOutcome, TwoBallotChoices, TwoBallotState } from '../types.ts';
import { loadStubbed, memoryStorage } from './stubbed.testSupport.ts';

const START = Date.parse('2027-05-25T10:00:00Z');
const CLOSE = START + 72 * 3600_000;
const ORGANIZER = `0x${'b'.repeat(40)}`;
const labels = [labelFor({ id: 1, title: 'One', body: 'Text' }), labelFor({ id: 2, title: 'Two', body: 'Text' })];
const link = { v: 1, contract: `0x${'1'.repeat(64)}`, server: 'https://node.test', agent: ORGANIZER, deciding: 1, comparison: 2 };
const ref: RoundRef = { server: link.server, agent: ORGANIZER, community: 'community', round: 'round' };

let now = START;
let me = '';
/** Every request that leaves the page for the organizer's node. */
let asked: string[] = [];
const kept = new Map<string, { choices: number[]; code: string; page: string; sentAt: number; by: number; recorded: boolean; used: boolean }>();

Date.now = () => now;
globalThis.localStorage = memoryStorage();
const nothing = () => { throw new Error('not part of this test'); };
const failure = { name: 'refused' };

/** The community's ballot papers: 1 to 3 are on the roll, 3 replaced since by 4, and 5 was taken after voting opened. */
const [ANA, BEN, CLEO, DANA] = ['1', '2', '3', '4'].map((n) => `0x${n.repeat(40)}`);
const papers = [[ANA, 1n], [BEN, 2n], [CLEO, 3n], [CLEO, 4n], [DANA, 5n]].map(([agent, commitment]) => ({ agent, commitment }));

interface Link { contract: string; poll: number }
const poll = (id: number) => ({
  id, kind: id === 1 ? 'approval' : 'quadratic', labels, credits: 100, minRoll: 3, closesAt: CLOSE / 1000, opensAt: CLOSE / 1000 + 60,
  openingEndsAt: CLOSE / 1000 + 90_000, cast: 0, counted: 0, spoiled: 0, totals: [0, 0], safe: true, poll: { scope: BigInt(id) },
});

interface Module {
  readTwoBallots: (ref: RoundRef) => Promise<TwoBallotState>;
  checkBoxes: (ref: RoundRef) => Promise<string>;
  sendBallots: (ref: RoundRef, choices: TwoBallotChoices, onProgress: () => void) => Promise<SendOutcome>;
}
const { readTwoBallots, checkBoxes, sendBallots } = await loadStubbed<Module>('./twoBallots.ts', import.meta.url, {
  '/api': {
    contractRead: async () => {
      asked.push('properties');
      return { pilot_ballot: JSON.stringify(link), pilot_round: JSON.stringify(defaultSettings(new Date(START - 1).toISOString(), new Date(CLOSE).toISOString())) };
    },
    contractWrite: nothing,
  },
  '/ibc': { currentAgent: () => me },
  '/glokiEngageCommunity': { NO_BALLOT_PAPERS: 'none', getCommunityMembers: async () => [], listsIssue: async () => true },
  '/glokiEngageInitiative': { registerInitiativeHost: () => {} },
  './round': { coded: (work: () => unknown) => work(), pilotError: (code: string, why: string) => new Error(`pilot/${code}: ${why}`), signedIn: () => me },
  '/secretBallot': {
    BOXES_DIFFER: failure.name, BOXES_UNCHECKED: failure.name, SCOPE_REPEATED: failure.name, MIN_VOTERS: 3, SECRET_BALLOT_PROPERTY: 'secret_ballot',
    secretVoteAvailable: () => true, sealedHandinAvailable: async () => true,
    readSecretBallot: async (from: Link) => {
      asked.push(`poll ${from.poll}`);
      return { link: from, subject: 'round', commitments: [1n, 2n, 3n], poll: poll(from.poll), ballots: [], readAt: now / 1000 };
    },
    ownReading: async (state: { link: Link }) => ({ digest: `digest ${state.link.poll}`, scope: BigInt(state.link.poll) }),
    checkWithEveryBox: async (states: unknown[]) => states.map(() => 'agree'),
    readPapers: async () => ({ papers }), crowdOf: () => ({ peers: 3, strangers: 0, absent: 0 }), enrolmentOf: async () => 'here',
    myBallot: (state: { link: Link }, agent: string) => kept.get(`${agent}/${state.link.poll}`) ?? null,
    myBallotCommitment: () => '0x1',
    // The boxes promise the ledger for ten minutes before the close: days away here.
    castSecretVote: async (state: { link: Link }, _community: string, choices: number[], _step: unknown, send: boolean) => {
      kept.set(`${me}/${state.link.poll}`, { choices, code: 'sealed', page: 'https://one.test', sentAt: send ? now / 1000 : 0, by: send ? CLOSE / 1000 - 540 : 0, recorded: false, used: false });
      return send ? 'sent' : 'kept';
    },
    countHere: nothing, countPoll: nothing, recountPoll: nothing, setUpTwoPolls: nothing,
  },
});

const choices: TwoBallotChoices = { approval: [1], quadratic: { 2: 3 } };
/** What the node is asked when a page of the round opens at this moment. */
async function opened(at: number): Promise<string[]> {
  now = at;
  asked = [];
  await readTwoBallots(ref);
  return asked;
}
const all = ['properties', 'poll 1', 'poll 2'];

let member = 0;
beforeEach(async () => {
  member += 1;
  me = `0x${String(member).padStart(40, '0')}`;
  assert.deepEqual(await opened(START), all);
  assert.equal(await checkBoxes(ref), 'agree');
});

test('Send asks the organizer’s node nothing, nor does the page in the two minutes after it', async () => {
  asked = [];
  const outcome = await sendBallots(ref, choices, () => {});
  assert.deepEqual([outcome.failed, outcome.sent], [[], ['approval', 'quadratic']]);
  assert.deepEqual(asked, []);
  assert.deepEqual(await opened(START + 1000), []);
  assert.deepEqual(await opened(START + 119_000), []);
});

test('after those two minutes a voter’s page asks what every other member’s asks, days before the ballot is due', async () => {
  const times = [2 * 60_000, 10 * 60_000, 3600_000, 48 * 3600_000].map((after) => START + after);
  const others: string[][] = [];
  for (const at of times) others.push(await opened(at));

  me = `0x${'c'.repeat(40)}`;
  await opened(START);
  await checkBoxes(ref);
  await sendBallots(ref, choices, () => {});
  const voters: string[][] = [];
  for (const at of times) voters.push(await opened(at));

  assert.deepEqual(voters, others);
  assert.deepEqual(others, times.map(() => all));
});

test('a Send refused because this ballot was sent before reads nothing at once either', async () => {
  // Sent from another tab, with other choices.
  for (const n of [1, 2]) kept.set(`${me}/${n}`, { choices: [0, 1], code: 'sealed', page: 'https://one.test', sentAt: START / 1000, by: CLOSE / 1000 - 540, recorded: false, used: false });
  asked = [];
  const outcome = await sendBallots(ref, choices, () => {});
  assert.deepEqual(outcome.failed.map((f) => f.reason), ['refused', 'refused']);
  await readTwoBallots(ref);
  assert.deepEqual(asked, []);
  assert.deepEqual(await opened(START + 121_000), all);
});

test('the close ends the quiet: everyone reads the count', async () => {
  await opened(CLOSE - 30_000);
  await sendBallots(ref, choices, () => {});
  assert.deepEqual(await opened(CLOSE - 1000), []);
  assert.deepEqual(await opened(CLOSE), all);
});

test('the voter list names who is on it, not who joined after voting opened, and asks for nothing more', async () => {
  asked = [];
  const { voters } = await readTwoBallots(ref);
  assert.deepEqual(voters, [ANA, BEN, CLEO]);
  assert.ok(asked.every((request) => all.includes(request)));
});
