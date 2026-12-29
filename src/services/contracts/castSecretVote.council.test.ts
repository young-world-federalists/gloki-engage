// Handing a secret ballot in, and the ballot keys: the app's own
// secretBallot.ts, with the node, the boxes and the proof replaced.
//   npm run test:council
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';
import { commitmentOfKey, identityKeyFor, newVoterSecret, voterIdentityFor } from '../ballot/identity.ts';
import { agreement } from '../ballot/handin.ts';

const ME = `0x${'a'.repeat(40)}`;
const COMMUNITY = `0x${'c'.repeat(64)}`;
const [ONE, TWO] = ['https://one.test', 'https://two.test'];
type Answer = { ok: boolean; status?: number; message: string };
const TOOK: Answer = { ok: true, status: 200, message: 'held' };
const BUSY: Answer = { ok: false, status: 429, message: 'this box is busy; try again in a minute' };

globalThis.localStorage = memoryStorage();
globalThis.fetch = (async () => new Response('{}')) as unknown as typeof fetch;
let papers: { agent: string; x: bigint; y: bigint }[] = [];
let handed: { box: string; text: string }[] = [];
let says: (box: string, turn: number) => Answer = () => TOOK;
let made = 0;
let whileMaking = async () => {};
let registered = 0;
let setting = () => ({ hash: 'chain' });
const no = async () => { throw new Error('not part of this test'); };

const M = await loadStubbed<typeof import('./secretBallot')>('./secretBallot.ts', import.meta.url, {
  '/ibc': { currentAgent: () => ME, deploy: no, publicRead: no, write: no },
  '/contractSources': { SECRET_BALLOT: {} },
  '/glokiEngageCommunity': { getBallotPapers: async () => papers, registerBallotPaper: async () => { registered += 1; } },
  '/ballot/index': {
    makeBallot: async ({ choices }: { choices: bigint[] }) => {
      made += 1;
      await whileMaking();
      return { ballot: { commitment: `ballot-${choices.join('')}` }, receipt: { choices, salt: new Uint8Array(1) } };
    },
    encodeBallotCode: (_: string, b: { commitment: string }) => b.commitment, encodePassCode: (p: { sealed: string }) => p.sealed, toHex: (x: unknown) => x,
    rollOf: () => ({ root: 1n }), voterIdentityFromKey: () => ({}), beaconChainOf: () => setting(), isHandinKey: () => true, trimBoxUrl: (u: string) => u,
    pollScope: (subject: string) => BigInt(subject), ticketScope: () => 8n, voteDigest: () => 'D', agreement, boxDigests: async (boxes: string[]) => boxes.map(() => 'D'),
    sealForBox: (_c: string, _p: number, to: string, _k: string, text: string) => ({ to, sealed: text }), ticketsFor: async (texts: unknown) => texts, proveMembership: no,
    passBallot: async (box: string, p: { sealed: string }) => { handed.push({ box, text: p.sealed }); return says(box, handed.filter((h) => h.box === box).length); },
    submitBallotCode: no,
  },
}, { VITE_BALLOT_NETWORK: JSON.stringify({ chain: {}, boxes: [{ url: ONE, key: 'k' }, { url: TWO, key: 'k' }] }) });

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const paperOf = (secret: Uint8Array, turn = 0) => { const [x, y] = voterIdentityFor(secret, COMMUNITY, turn).publicKey; return { agent: ME, x, y }; };
const commitment = (p: { x: bigint; y: bigint }) => commitmentOfKey(p.x, p.y);
const secret = newVoterSecret();
const holding = (s: Uint8Array) => localStorage.setItem(`gloki.ballot.key.${ME}`, hex(s));
type State = Parameters<typeof M.castSecretVote>[0];
let votes = 0;
/** An open vote whose roll holds my first paper, and that both boxes confirmed when the page showed it. */
const openVote = async (): Promise<State> => {
  const state = {
    link: { contract: `0x${String(++votes).padStart(64, '0')}`, server: 'https://node.test', agent: ME, poll: 1 }, subject: String(votes),
    commitments: [commitment(papers[0])], ballots: [], readAt: 0, poll: { id: 1, closesAt: Date.now() / 1000 + 9000, poll: { scope: BigInt(votes) } },
  } as unknown as State;
  assert.equal(await M.checkWithBoxes(state), 'agree');
  return state;
};
const flush = async () => { for (let i = 0; i < 50; i++) await new Promise((r) => setImmediate(r)); };

beforeEach(() => {
  localStorage.clear();
  holding(secret);
  papers = [paperOf(secret)];
  [handed, made, registered] = [[], 0, 0];
  says = () => TOOK;
  whileMaking = async () => {};
});

// First: the setting is read once, and kept when it could be.
test('a ballot library that did not load once does not hold Send back for good', async () => {
  const good = setting;
  setting = () => { throw new Error('Failed to fetch dynamically imported module'); };
  await assert.rejects(openVote(), /unknown/);
  setting = good;
  await openVote();
});

test('two Sends at once make one ballot, and the page shows the one the boxes hold (H3-5, H4-4)', async () => {
  const state = await openVote();
  whileMaking = flush;
  const steps: string[] = [];
  const first = M.castSecretVote(state, COMMUNITY, [3, 0]);
  const second = M.castSecretVote(state, COMMUNITY, [0, 3], (s) => steps.push(s));
  assert.deepEqual(await Promise.all([first, second]), ['sent', 'sent']);
  assert.equal(made, 1);
  assert.deepEqual(handed.map((h) => h.text), ['ballot-30', 'ballot-30']);
  const mine = M.myBallot({ ...state, ballots: ['ballot-30'] }, ME);
  assert.deepEqual([mine?.choices, mine?.recorded, mine?.used], [[3, 0], true, false]);
  assert.equal(steps.at(-1), 'sending');
});

test('a Send that meets one that only makes the ballot hands that ballot in', async () => {
  const state = await openVote();
  whileMaking = flush;
  const outcomes = await Promise.all([
    M.castSecretVote(state, COMMUNITY, [3, 0], undefined, false), M.castSecretVote(state, COMMUNITY, [3, 0]),
  ]);
  assert.deepEqual([outcomes, made, handed.length], [['kept', 'sent'], 1, 2]);
});

test('a Send that broke off holds nobody back: the next one makes the ballot', async () => {
  const state = await openVote();
  whileMaking = async () => { throw new Error('out of memory'); };
  const both = await Promise.allSettled([M.castSecretVote(state, COMMUNITY, [3, 0]), M.castSecretVote(state, COMMUNITY, [3, 0])]);
  assert.deepEqual(both.map((b) => b.status), ['rejected', 'rejected']);
  whileMaking = async () => {};
  assert.equal(await M.castSecretVote(state, COMMUNITY, [0, 3]), 'sent');
  assert.deepEqual(M.myChoices(state.link, ME), [0, 3]);
});

/** What another tab leaves behind for a vote. */
const otherTab = (state: State) => localStorage.setItem(`gloki.ballot.receipts.${ME}`, JSON.stringify({
  [`${state.link.contract}/1`]: {
    commitment: 'ballot-30', choices: ['3', '0'], salt: '00', code: 'ballot-30', sentAt: 5,
    sealed: { [ONE]: { to: TWO, sealed: 'ballot-30' }, [TWO]: { to: ONE, sealed: 'ballot-30' } },
  },
}));

test('without locks, a ballot another tab kept meanwhile is not replaced (H3-5, H4-4)', async () => {
  const state = await openVote();
  whileMaking = async () => otherTab(state);
  assert.equal(await M.castSecretVote(state, COMMUNITY, [0, 3]), 'sent');
  assert.deepEqual(M.myChoices(state.link, ME), [3, 0]);
  assert.deepEqual(handed.map((h) => h.text), ['ballot-30', 'ballot-30']);
});

test('with locks, a second tab waits for the first and makes no ballot of its own (H3-5, H4-4)', async (t) => {
  const state = await openVote();
  const asked: string[] = [];
  const locks = { request: async (name: string, _o: unknown, run: () => unknown) => { asked.push(name); otherTab(state); return run(); } };
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
  t.after(() => { if (before) Object.defineProperty(globalThis, 'navigator', before); });
  assert.equal(await M.castSecretVote(state, COMMUNITY, [0, 3]), 'sent');
  assert.equal(made, 0);
  assert.equal(asked.length, 1);
  assert.ok(asked[0].includes(ME) && asked[0].includes(state.link.contract));
  // A lock that is never given does not lose the vote.
  locks.request = async () => { throw new DOMException('waited too long', 'TimeoutError'); };
  assert.equal(await M.castSecretVote(await openVote(), COMMUNITY, [0, 3]), 'sent');
});

test('a box that is busy gets the same text again; one that stays busy means not sent (H2-5)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const settle = async <T>(work: Promise<T>): Promise<T> => {
    let done = false;
    void work.finally(() => { done = true; });
    for (let i = 0; i < 100 && !done; i++) { await flush(); t.mock.timers.tick(1000); }
    return work;
  };
  const state = await openVote();
  says = (box, turn) => (box === TWO && turn < 3 ? BUSY : TOOK);
  assert.equal(await settle(M.castSecretVote(state, COMMUNITY, [3, 0])), 'sent');
  assert.deepEqual(handed.map((h) => h.box), [ONE, TWO, TWO, TWO]);
  assert.equal(new Set(handed.map((h) => h.text)).size, 1);

  const stuck = await openVote();
  handed = [];
  says = (box) => (box === TWO ? BUSY : TOOK);
  assert.equal(await settle(M.castSecretVote(stuck, COMMUNITY, [3, 0])), 'failed');
  assert.equal(handed.filter((h) => h.box === ONE).length, 1);
  assert.equal(M.myBallot(stuck, ME)?.sentAt, 0);
  // Asked to send again: the same ballot, and it goes.
  const texts = handed.map((h) => h.text);
  says = () => TOOK;
  assert.equal(await settle(M.castSecretVote(stuck, COMMUNITY, [3, 0])), 'sent');
  assert.deepEqual([...new Set([...texts, ...handed.map((h) => h.text)])], ['ballot-30']);
});

test('voting has closed only when every box that answers says so', async () => {
  const CLOSED: Answer = { ok: false, status: 409, message: 'The poll is closed' };
  const AWAY: Answer = { ok: false, message: 'no answer' };
  const outcome = async (one: Answer, two: Answer) => {
    const state = await openVote();
    says = (box) => (box === ONE ? one : two);
    const how = await M.castSecretVote(state, COMMUNITY, [3, 0]);
    return [how, M.myBallot(state, ME)?.sentAt === 0];
  };
  assert.deepEqual(await outcome(CLOSED, CLOSED), ['closed', true]);
  assert.deepEqual(await outcome(CLOSED, AWAY), ['closed', true]);
  assert.deepEqual(await outcome(AWAY, CLOSED), ['closed', true]);
  // Neither answered, or one refused for a reason of its own: it can go again.
  assert.deepEqual(await outcome(AWAY, AWAY), ['failed', true]);
  assert.deepEqual(await outcome(CLOSED, { ok: false, status: 400, message: 'Unknown roll' }), ['failed', true]);
  // The paper was used elsewhere, and one box took it: as before.
  assert.deepEqual(await outcome(CLOSED, { ok: false, status: 409, message: 'This voter has already voted' }), ['used', true]);
  assert.deepEqual(await outcome(CLOSED, TOOK), ['sent', false]);
});

test('the eleventh ballot paper is refused by name, before the passkey is asked (H4-8)', async () => {
  papers = Array.from({ length: 10 }, () => paperOf(newVoterSecret()));
  await assert.rejects(M.takeBallotPaper(COMMUNITY, true), { name: M.NO_MORE_PAPERS });
  assert.equal(registered, 0);
  papers = papers.slice(0, 9);
  await M.takeBallotPaper(COMMUNITY, true);
  assert.equal(registered, 1);
});

test('a key of another paper than the one needed is said to be that, and a vote\'s page shows the key it goes by (H4-11)', async () => {
  const other = newVoterSecret();
  papers = [paperOf(secret), paperOf(other)];
  const read = await M.readPapers(COMMUNITY, true);
  const roll = [commitment(papers[0])];
  const [first, later] = [secret, other].map((s) => `gloki-ballot-key-1.${hex(identityKeyFor(s, COMMUNITY, 0))}`);
  localStorage.clear();
  assert.equal(await M.importBallotKey(read, ME, later, roll), 'other');
  assert.equal(await M.importBallotKey(read, ME, first, roll), 'ok');
  // Outside a vote the latest paper's key is the one that is needed.
  assert.equal(await M.importBallotKey(read, ME, later), 'ok');
  assert.equal(await M.importBallotKey(read, ME, first), 'other');
  // This browser now holds both.
  assert.equal(await M.exportBallotKey(read, ME, roll), first);
  assert.equal(await M.exportBallotKey(read, ME), later);
});

