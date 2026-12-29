// Sealed or not sent (docs/PILOT.md, decision 16): with `sealedOnly`,
// castSecretVote (services/contracts/secretBallot.ts) hands a ballot in sealed
// through another box or not at all. The module is the app's own; the node and
// the calls to the boxes are replaced and written down.
//   npm run test:pilot
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from './stubbed.testSupport.ts';

const ME = `0x${'a'.repeat(40)}`;
const BOXES = ['https://one.test', 'https://two.test'];
/** Each box has a key of its own, as in a real network. */
const KEYS = ['key one', 'key two'];
const LINK = { contract: `0x${'1'.repeat(64)}`, server: 'https://node.test', agent: `0x${'b'.repeat(40)}`, poll: 1 };

type Answer = { ok: boolean; status?: number; message: string; by?: number };
const calls = { sealed: [] as { box: string; text: unknown }[], open: [] as string[] };
/** What each box says to a sealed text. */
let boxSays: Record<string, Answer> = {};

const nothing = () => { throw new Error('not part of this test'); };
globalThis.localStorage = memoryStorage();
globalThis.fetch = (async () => new Response('{}')) as typeof fetch;

type Cast = (state: unknown, community: string, choices: number[], onStep?: undefined, send?: boolean, options?: { sealedOnly?: boolean }) => Promise<string>;
const withKeys = JSON.stringify({ chain: {}, boxes: BOXES.map((url, i) => ({ url, key: KEYS[i] })) });
const { castSecretVote } = await loadStubbed<{ castSecretVote: Cast }>('../../contracts/secretBallot.ts', import.meta.url, {
  '/ibc': { currentAgent: () => ME, deploy: nothing, publicRead: nothing, write: nothing },
  '/contractSources': { SECRET_BALLOT: {} },
  '/glokiEngageCommunity': { getBallotPapers: nothing, registerBallotPaper: nothing },
  '/ballot/index': {
    makeBallot: nothing, encodeBallotCode: nothing, encodePassCode: nothing, rollOf: nothing, voterIdentityFromKey: nothing, toHex: nothing,
    beaconChainOf: () => ({ hash: 'chain' }), isHandinKey: () => true, trimBoxUrl: (url: string) => url,
    sealForBox: (...[, , to, , text]: string[]) => ({ sealed: `${text} for ${to}` }),
    passBallot: async (box: string, text: unknown): Promise<Answer> => { calls.sealed.push({ box, text }); return boxSays[box]; },
    submitBallotCode: async (boxes: string[], code: string): Promise<Answer[]> => { calls.open.push(code); return boxes.map(() => ({ ok: true, message: '' })); },
  },
}, { VITE_BALLOT_NETWORK: withKeys });

const state = { link: LINK, subject: 'round', commitments: [], ballots: [], readAt: 0, poll: { id: 1, closesAt: Date.now() / 1000 + 3600 } };
/** Hands in the ballot this device made earlier. */
const cast = (sealedOnly: boolean) => castSecretVote(state, 'community', [1, 0], undefined, true, { sealedOnly });

const took: Answer = { ok: true, message: '' };
const refused: Answer = { ok: false, status: 500, message: 'away' };

beforeEach(() => {
  calls.sealed = [];
  calls.open = [];
  boxSays = { [BOXES[0]]: took, [BOXES[1]]: took };
  const sealed = Object.fromEntries(BOXES.map((box) => [box, { sealed: `kept for ${box}` }]));
  localStorage.setItem(`gloki.ballot.receipts.${ME}`, JSON.stringify({
    [`${LINK.contract}/1`]: { commitment: '0x1', choices: ['1', '0'], salt: '00', code: 'OPEN-CODE', sentAt: 0, sealed },
  }));
});

test('with both boxes there, a ballot goes sealed through each of them and nowhere else', async () => {
  assert.equal(await cast(true), 'sent');
  assert.deepEqual(calls.sealed.map((c) => c.box).sort(), BOXES);
  assert.deepEqual(calls.open, []);
});

test('sealedOnly: with one box away the send has failed, and nothing goes unsealed', async () => {
  for (const box of BOXES) {
    boxSays = { ...boxSays, [BOXES[0]]: took, [BOXES[1]]: took, [box]: refused };
    assert.equal(await cast(true), 'failed', box);
  }
  boxSays = { [BOXES[0]]: refused, [BOXES[1]]: refused };
  assert.equal(await cast(true), 'failed');
  assert.deepEqual(calls.open, []);
});

test('sealedOnly: a ballot sent again after its time goes sealed too', async () => {
  assert.equal(await cast(true), 'sent');
  assert.equal(await cast(true), 'sent');
  assert.equal(calls.sealed.length, 4);
  assert.deepEqual(calls.open, []);
});

test('every secret vote, not only the pilot\'s: with two boxes that seal, the same failure sends nothing unsealed (26 December 2026)', async () => {
  boxSays = { ...boxSays, [BOXES[1]]: refused };
  assert.equal(await cast(false), 'failed');
  assert.deepEqual(calls.open, []);
  boxSays = { [BOXES[0]]: took, [BOXES[1]]: took };
  assert.equal(await cast(false), 'sent');
  assert.deepEqual(calls.open, []);
});
