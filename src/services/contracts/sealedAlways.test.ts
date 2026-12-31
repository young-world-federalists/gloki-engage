// A build whose boxes cannot seal a ballot between them (fewer than two with a
// hand-in key) still sends a secret ballot straight to every box: there is no
// sealed way to wait for. With two such boxes it never does
// (services/pilot/real/sealedOnly.test.ts). node --test src/services/contracts/sealedAlways.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';

const ME = `0x${'a'.repeat(40)}`;
const BOXES = ['https://one.test', 'https://two.test'];
const LINK = { contract: `0x${'1'.repeat(64)}`, server: 'https://node.test', agent: `0x${'b'.repeat(40)}`, poll: 1 };
const calls = { sealed: 0, open: [] as string[] };
const nothing = () => { throw new Error('not part of this test'); };
globalThis.localStorage = memoryStorage();
globalThis.fetch = (async () => new Response('{}')) as typeof fetch;

type Cast = (state: unknown, community: string, choices: number[], onStep?: undefined, send?: boolean, options?: { sealedOnly?: boolean }) => Promise<string>;
// One box with a key, one without: no sealed way.
const oneKey = JSON.stringify({ chain: {}, boxes: [{ url: BOXES[0], key: 'key' }, { url: BOXES[1] }] });
const { castSecretVote } = await loadStubbed<{ castSecretVote: Cast }>('../contracts/secretBallot.ts', import.meta.url, {
  '/ibc': { currentAgent: () => ME, deploy: nothing, publicRead: nothing, write: nothing },
  '/contractSources': { SECRET_BALLOT: {} },
  '/glokiEngageCommunity': { getBallotPapers: nothing, registerBallotPaper: nothing },
  '/ballot/index': {
    makeBallot: nothing, encodeBallotCode: nothing, encodePassCode: nothing, rollOf: nothing, voterIdentityFromKey: nothing, toHex: nothing,
    beaconChainOf: () => ({ hash: 'chain' }), isHandinKey: () => true, trimBoxUrl: (url: string) => url,
    sealForBox: nothing,
    passBallot: async () => { calls.sealed += 1; return { ok: true, message: '' }; },
    submitBallotCode: async (boxes: string[], code: string) => { calls.open.push(code); return boxes.map(() => ({ ok: true, message: '' })); },
  },
}, { VITE_BALLOT_NETWORK: oneKey });

test('without two boxes that seal, a ballot goes straight to every box', async () => {
  localStorage.setItem(`gloki.ballot.receipts.${ME}`, JSON.stringify({
    [`${LINK.contract}/1`]: { commitment: '0x1', choices: ['1', '0'], salt: '00', code: 'OPEN-CODE', sentAt: 0 },
  }));
  const state = { link: LINK, subject: 'round', commitments: [], ballots: [], readAt: 0, poll: { id: 1, closesAt: Date.now() / 1000 + 3600 } };
  assert.equal(await castSecretVote(state, 'community', [1, 0], undefined, true), 'sent');
  assert.equal(calls.sealed, 0);
  assert.deepEqual(calls.open, ['OPEN-CODE']);
  // Asked for sealed only, it refuses before anything is made.
  await assert.rejects(castSecretVote(state, 'community', [1, 0], undefined, true, { sealedOnly: true }), /no two ballot boxes/);
});
