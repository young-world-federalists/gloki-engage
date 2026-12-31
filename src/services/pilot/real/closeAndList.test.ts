// What the round's vote says when a ballot meets the close, on a device whose
// clock is wrong, when the voter
// list repeats a voter, and when a recount cannot open every ballot. The module
// (twoBallots.ts) is the app's own; the network and the ballot code are replaced.
//   npm run test:pilot
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { labelFor, defaultSettings } from '../rules.ts';
import type { BallotLink, RecountVerdict, RoundRef, SendOutcome, TwoBallotChoices, TwoBallotState } from '../types.ts';
import { setClockOffset } from '../../pathway/voteClock.ts';
import { loadStubbed, memoryStorage } from './stubbed.testSupport.ts';

const START = Date.parse('2027-05-25T10:00:00Z');
const CLOSE = START + 72 * 3600_000;
const ORGANIZER = `0x${'b'.repeat(40)}`;
const labels = [labelFor({ id: 1, title: 'One', body: 'Text' }), labelFor({ id: 2, title: 'Two', body: 'Text' })];
const link: BallotLink = { v: 1, contract: `0x${'1'.repeat(64)}`, server: 'https://node.test', agent: ORGANIZER, deciding: 1, comparison: 2 };
const ref: RoundRef = { server: link.server, agent: ORGANIZER, community: 'community', round: 'round' };

let now = START;
let me = '';
let asked: string[] = [];
let roll: bigint[] = [];
let strangers = 0;
let papers: { agent: string; commitment: bigint }[] = [];
/** What the recount of each poll finds (services/ballot/tally.ts). */
let found: Record<number, { agrees: boolean; ballots: number; byHand?: number }> = {};
/** How handing in each poll's ballot ends. */
let handIn: Record<number, string> = {};
/** What happens while a ballot is handed in. */
let onHandIn = () => {};
let makingFails: Error | null = null;
let casts = 0;
const kept = new Map<string, { choices: number[]; code: string; page: string; sentAt: number; by: number; recorded: boolean; used: boolean }>();

Date.now = () => now;
globalThis.localStorage = memoryStorage();
const nothing = () => { throw new Error('not part of this test'); };
const failure = { name: 'refused' };

interface Link { contract: string; poll: number }
const poll = (id: number) => ({
  id, kind: id === 1 ? 'approval' : 'quadratic', labels, credits: 100, minRoll: 3, closesAt: CLOSE / 1000, opensAt: CLOSE / 1000 + 60,
  openingEndsAt: CLOSE / 1000 + 90_000, cast: 0, counted: 0, spoiled: 0, totals: [0, 0], safe: new Set(roll).size === roll.length, poll: { scope: BigInt(id) },
});

interface Module {
  recount: (ref: RoundRef) => Promise<RecountVerdict>;
  publicRecount: (link: BallotLink) => Promise<RecountVerdict>;
  readTwoBallots: (ref: RoundRef) => Promise<TwoBallotState>;
  unsentChoices: (ref: RoundRef) => Partial<TwoBallotChoices>;
  checkBoxes: (ref: RoundRef) => Promise<string>;
  sendBallots: (ref: RoundRef, choices: TwoBallotChoices, onProgress: () => void) => Promise<SendOutcome>;
}
const vote = await loadStubbed<Module>('./twoBallots.ts', import.meta.url, {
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
      return { link: from, subject: 'round', commitments: roll, poll: poll(from.poll), ballots: [], readAt: now / 1000 };
    },
    // As the app's own: a roll that repeats a voter has no root, so no digest (services/ballot/roll.ts).
    ownReading: async (state: { link: Link; commitments: bigint[] }) => {
      if (new Set(state.commitments).size !== state.commitments.length) throw Object.assign(new Error('a voter is on the roll more than once'), { code: 'malformed' });
      return { digest: `digest ${state.link.poll}`, scope: BigInt(state.link.poll) };
    },
    checkWithEveryBox: async (states: unknown[]) => states.map(() => 'agree'),
    readPapers: async () => ({ papers }), crowdOf: () => ({ peers: 3, strangers, absent: 0 }), enrolmentOf: async () => 'here',
    myBallot: (state: { link: Link }, agent: string) => kept.get(`${agent}/${state.link.poll}`) ?? null,
    myBallotCommitment: () => '0x1',
    castSecretVote: async (state: { link: Link }, _community: string, choices: number[], _step: unknown, send: boolean) => {
      casts += 1;
      if (!send && makingFails) throw makingFails;
      if (send) onHandIn();
      const how = send ? handIn[state.link.poll] : 'kept';
      kept.set(`${me}/${state.link.poll}`, { choices, code: 'sealed', page: 'https://one.test', sentAt: how === 'sent' ? now / 1000 : 0, by: 0, recorded: false, used: false });
      return how;
    },
    countHere: nothing, countPoll: nothing, recountPoll: async (state: { link: Link }) => found[state.link.poll], setUpTwoPolls: nothing,
  },
});

const choices: TwoBallotChoices = { approval: [1], quadratic: { 2: 3 } };
const send = () => vote.sendBallots(ref, choices, () => {});

let member = 0;
beforeEach(async () => {
  member += 1;
  me = `0x${String(member).padStart(40, '0')}`;
  now = START;
  setClockOffset(0);
  roll = [1n, 2n, 3n];
  strangers = 0;
  papers = [];
  handIn = { 1: 'sent', 2: 'sent' };
  onHandIn = () => {};
  makingFails = null;
  await vote.readTwoBallots(ref);
  await vote.checkBoxes(ref);
  asked = [];
  casts = 0;
});

test('a ballot that met the close is named, with no code to hand in, beside the one that arrived', async () => {
  handIn = { 1: 'sent', 2: 'closed' };
  const outcome = await send();
  assert.deepEqual(outcome.sent, ['approval']);
  assert.deepEqual(outcome.failed, [{ kind: 'quadratic', reason: 'closed' }]);
  assert.deepEqual(asked, [], 'the close asks the organizer’s node nothing');
});

test('when one ballot met the close, the other that did not arrive cannot go again either', async () => {
  handIn = { 1: 'failed', 2: 'closed' };
  const outcome = await send();
  assert.deepEqual(outcome.failed, [{ kind: 'approval', reason: 'closed' }, { kind: 'quadratic', reason: 'closed' }]);
});

test('voting that closed by this device’s clock alone is told apart from what the boxes said', async () => {
  makingFails = Object.assign(new Error('this poll is closed'), { code: 'poll-closed' });
  assert.deepEqual((await send()).failed.map((f) => f.reason), ['closed-here', 'closed-here']);
  now = CLOSE;
  casts = 0;
  assert.deepEqual((await send()).failed.map((f) => f.reason), ['closed-here', 'closed-here']);
  assert.equal(casts, 0);
});

test('a phone ten minutes fast crosses its own close at Send: once its clock is right the kept ballots go, and no Send asks the organizer’s node', async () => {
  handIn = { 1: 'failed', 2: 'failed' };
  now = CLOSE - 1000;
  onHandIn = () => { now = CLOSE + 1000; };
  assert.deepEqual((await send()).failed, [{ kind: 'approval', reason: 'closed-here' }, { kind: 'quadratic', reason: 'closed-here' }]);
  assert.deepEqual(asked, []);
  assert.notEqual((await vote.readTwoBallots(ref)).status, 'open');
  setClockOffset(-10 * 60_000);
  onHandIn = () => {};
  assert.equal((await vote.readTwoBallots(ref)).status, 'open');
  assert.deepEqual(vote.unsentChoices(ref), choices);
  handIn = { 1: 'sent', 2: 'sent' };
  asked = [];
  assert.deepEqual((await send()).failed, []);
  assert.deepEqual(asked, []);
});

test('the boxes’ word stands over this device’s clock when both say closed', async () => {
  handIn = { 1: 'failed', 2: 'closed' };
  onHandIn = () => { now = CLOSE; };
  assert.deepEqual((await send()).failed.map((f) => f.reason), ['closed', 'closed']);
});

test('a box that is away, or a paper used elsewhere, is not the close', async () => {
  handIn = { 1: 'failed', 2: 'used' };
  assert.deepEqual((await send()).failed, [{ kind: 'approval', reason: 'box', pasteCode: 'sealed' }, { kind: 'quadratic', reason: 'refused' }]);
});

const DAY = 24 * 3600_000;

test('a phone four days ahead neither calls the vote closed nor refuses a ballot, once its clock is corrected', async () => {
  now = START + 4 * DAY;
  assert.notEqual((await vote.readTwoBallots(ref)).status, 'open');
  setClockOffset(-4 * DAY);
  asked = [];
  assert.equal((await vote.readTwoBallots(ref)).status, 'open');
  assert.equal(asked.length, 3, 'the reading it took for the last one is not kept');
  assert.deepEqual((await send()).failed, []);
});

test('a phone four days behind makes no ballot after the close, once its clock is corrected', async () => {
  setClockOffset(4 * DAY);
  assert.deepEqual((await send()).failed.map((f) => f.reason), ['closed-here', 'closed-here']);
  assert.equal(casts, 0);
});

test('a clock put right just after Send neither ends the quiet early nor stretches it', async () => {
  for (const offset of [DAY, -DAY]) {
    now = START;
    setClockOffset(0);
    await send();
    asked = [];
    setClockOffset(offset);
    now = START + 119_000;
    await vote.readTwoBallots(ref);
    assert.deepEqual(asked, [], `after ${offset}`);
    now = START + 121_000;
    await vote.readTwoBallots(ref);
    assert.deepEqual(asked, ['properties', 'poll 1', 'poll 2'], `after ${offset}`);
  }
});

test('a voter list that names a voter twice is told apart from one with a voter this device does not know; neither gives a number or a ballot', async () => {
  const twoPapers = [{ agent: '0xA', commitment: 1n }, { agent: '0xa', commitment: 2n }];
  const cases: [string, () => void][] = [
    ['voter-list', () => { roll = [1n, 2n, 3n, 3n]; }],
    ['voter-list', () => { roll = [1n, 2n, 3n]; strangers = 1; papers = twoPapers; }],
    // Someone who joined just before voting opened, on a device whose copy is behind.
    ['voter-unknown', () => { papers = []; }],
  ];
  for (const [cause, spoil] of cases) {
    spoil();
    const state = await vote.readTwoBallots(ref);
    assert.deepEqual([state.status, state.cause, state.rollSize, state.voters], ['unusable', cause, 0, undefined]);
    // The good reading this page had before is not voted on either.
    const outcome = await send();
    assert.deepEqual([outcome.sent, outcome.failed.map((f) => f.reason), casts], [[], ['refused', 'refused'], 0]);
    assert.equal(await vote.checkBoxes(ref), 'unknown');
  }
  roll = [1n, 2n, 3n];
  strangers = 0;
  assert.equal((await vote.readTwoBallots(ref)).status, 'open');
});

test('ballots only their voters could open are counted out of both polls, for members and for the public page', async () => {
  now = CLOSE + 120_000;
  for (const [approval, quadratic, byHand] of [[undefined, undefined, undefined], [undefined, 1, 1], [1, 2, 3]]) {
    found = { 1: { agrees: true, ballots: 5, byHand: approval }, 2: { agrees: true, ballots: 4, byHand: quadratic } };
    for (const verdict of [await vote.recount(ref), await vote.publicRecount(link)]) {
      assert.deepEqual([verdict.state, verdict.ballots, verdict.byHand], ['matches', 9, byHand]);
    }
  }
  found = { 1: { agrees: true, ballots: 5 }, 2: { agrees: false, ballots: 4, byHand: 1 } };
  assert.equal((await vote.recount(ref)).state, 'differs');
});
