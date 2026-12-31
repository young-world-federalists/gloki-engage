// What an open secret vote's page asks, and when, and when Send may be on: the
// app's own useSecretVote.ts and secretBallot.ts, with the node, the boxes and
// the proof replaced and written down, on a clock the test moves.
//   npm run test:council
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { loadStubbed, memoryStorage } from '../services/pilot/real/stubbed.testSupport.ts';
import { commitmentOfKey, newVoterSecret, voterIdentityFor } from '../services/ballot/identity.ts';
import { agreement } from '../services/ballot/handin.ts';
import { mount } from './hookRunner.testSupport.ts';
import { setClockOffset } from '../services/pathway/voteClock.ts';
import type { AwaitedVote, SecretVote } from './useSecretVote';

const runner = new URL('./hookRunner.testSupport.ts', import.meta.url).href;
registerHooks({ resolve: (s, c, next) => (s === 'react' ? { url: runner, shortCircuit: true } : next(s, c)) });
globalThis.localStorage = memoryStorage();
(globalThis as unknown as { window: unknown }).window = globalThis;

const ME = `0x${'a'.repeat(40)}`;
const COMMUNITY = `0x${'c'.repeat(64)}`;
const ISSUE = `0x${'d'.repeat(64)}`;
const [ONE, TWO] = ['https://one.test', 'https://two.test'];
const LINK = { contract: `0x${'2'.repeat(64)}`, server: 'https://organizer.test', agent: ME, poll: 1 };
mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
const T0 = Date.now() / 1000;
const at = () => Date.now() / 1000 - T0;
const flush = async () => {
  for (let i = 0; i < 300; i++) await Promise.resolve();
  await new Promise((r) => setImmediate(r));
};
const pass = async (seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds; i++) { mock.timers.tick(1000); await flush(); each?.(); }
};
const wait = (seconds: number) => (seconds ? new Promise<void>((r) => setTimeout(r, seconds * 1000)) : Promise.resolve());

const secret = newVoterSecret();
const papers = [ME, `0x${'1'.repeat(40)}`, `0x${'2'.repeat(40)}`].map((agent, i) => {
  const [x, y] = voterIdentityFor(i ? newVoterSecret() : secret, COMMUNITY, 0).publicKey;
  return { agent, x, y };
});
const members = papers.map((p) => p.agent);
let log: { s: number; to: 'node' | 'box' | 'device'; what: string }[] = [];
const note = (to: 'node' | 'box' | 'device', what: string) => { log.push({ s: at(), to, what }); };
/** `readsAt`: when, in seconds from T0, the boxes will have read the vote; until then they say "not ready". `twoCarries`: whether box two takes the vote on. */
let world = { twoIsUp: true, twoCarries: true, boxTakes: 0, readTakes: 0, readsAt: 0, digest: 'D' };
/** When, in seconds from T0, an author's set-up points the issue at its ballot; and whether the issue can be read. */
let linkedAt = 0;
let linkFails = false;
/** Whether this device reaches no box at all (its own line is down); what each box says it carried after a close. */
let offline = false;
let carriedSays: Record<string, number> = {};
const record = {
  subject: ISSUE, commitments: papers.map((p) => String(commitmentOfKey(p.x, p.y))), ballots: [],
  poll: { question: '', cast: '0', counted: '0', spoiled: '0', totals: [] },
};
const user = { user: { serverUrl: 'https://mine.test', publicKey: ME }, communities: { communityMembers: { [COMMUNITY]: members } } };
globalThis.fetch = (async (u: URL) => {
  const url = new URL(u);
  // The look at each box's health that every page showing an open vote makes once a minute (boxesAway).
  if (url.pathname.endsWith('/health')) {
    note('box', `health ${url.host}`);
    if (offline || (url.host === 'two.test' && !world.twoIsUp)) throw new TypeError('fetch failed');
    return new Response('{"ok":true,"version":"1.0.3"}', { status: 200 });
  }
  // After the close: how many voters a box carried a sealed ballot for (ballotsLost).
  if (url.pathname.startsWith('/carried/')) {
    note('box', `carried ${url.host}`);
    const n = carriedSays[url.host];
    return n === undefined ? new Response('{}', { status: 404 }) : new Response(JSON.stringify({ voters: n }), { status: 200 });
  }
  note('box', `serve ${url.host}`);
  return new Response('{}', { status: world.twoCarries || url.host !== 'two.test' ? 200 : 403 });
}) as unknown as typeof fetch;
const no = async () => { throw new Error('not part of this test'); };

const stubs = {
  '/useVoters': { useVoters: () => ({ ids: members, status: 'ready', retry: no }) },
  '/store/hooks': { useAppDispatch: () => () => {}, useAppSelector: (f: (s: unknown) => unknown) => f(user) },
  '/communitiesSlice': { fetchCommunityMembers: () => {} },
  '/dataMode': { isDemoDataMode: () => false },
  '/services/secretVote': { secretVoteLinkOf: async () => { note('node', 'link'); if (linkFails) throw new Error('no answer'); return at() >= linkedAt ? LINK : 'open'; }, secretVoteOffered: () => true },
  '/ibc': { currentAgent: () => ME, deploy: no, write: no, publicRead: async (_h: unknown, _c: string, method: string) => { note('node', method); await wait(world.readTakes); return record; } },
  '/contractSources': { SECRET_BALLOT: {} },
  '/glokiEngageCommunity': {
    NO_BALLOT_PAPERS: 'NoBallotPapers', listsIssue: async () => true, registerBallotPaper: no,
    getBallotPapers: async () => { note('node', 'get_ballot_papers'); return papers; },
  },
  '/ballot/index': {
    makeBallot: async ({ choices }: { choices: bigint[] }) => { note('device', 'made'); return { ballot: { commitment: `ballot-${choices.join('')}` }, receipt: { choices, salt: new Uint8Array(1) } }; },
    encodeBallotCode: (_: string, b: { commitment: string }) => b.commitment, encodePassCode: (p: { sealed: string }) => p.sealed, toHex: (x: unknown) => x,
    rollOf: (roll: bigint[]) => { if (new Set(roll).size !== roll.length) throw new Error('a voter is on the roll more than once'); return { root: 1n }; }, voterIdentityFromKey: () => ({}), beaconChainOf: () => ({ hash: 'chain' }), isHandinKey: () => true, trimBoxUrl: (u: string) => u,
    pollOf: (id: number) => ({ id, kind: 'quadratic', labels: ['1', '2'], credits: 100, min_roll: 3, closes_at: T0 + 86_400, opening_ends_at: T0 + 180_000, scope: 7n, timelock: {} }),
    opensAt: () => T0 + 90_000, assertSafeToSeal: () => {}, pollScope: () => 7n, ticketScope: () => 8n, voteDigest: () => world.digest, agreement,
    sealForBox: (_c: string, _p: number, to: string, _k: string, sealed: string) => ({ to, sealed: `${sealed} for ${to}` }), ticketsFor: async (texts: unknown) => texts, proveMembership: no,
    boxDigests: async (boxes: string[], _c: string, _p: number, _f: unknown, onNotReady?: (u: string) => void) => { boxes.forEach((u) => note('box', `digest ${new URL(u).host}`)); await wait(world.boxTakes); return boxes.map((u) => {
      if (u === TWO && !world.twoIsUp) return null;
      if (at() >= world.readsAt && (u !== TWO || world.twoCarries)) return world.digest;
      onNotReady?.(u);
      return null;
    }); },
    passBallot: async (u: string) => { note('box', `ballot ${new URL(u).host}`); return { ok: true, status: 200, message: 'held', by: T0 + at() }; },
    submitBallotCode: no,
  },
};
const env = { VITE_BALLOT_NETWORK: JSON.stringify({ chain: {}, boxes: [{ url: ONE, key: 'k' }, { url: TWO, key: 'k' }] }) };
const H = await loadStubbed<typeof import('./useSecretVote')>('./useSecretVote.ts', import.meta.url, stubs, env);
const B = await import('../services/contracts/secretBallot.ts');

const open = async (over: Partial<typeof world>) => {
  // A digest of its own: what the boxes said of one vote is remembered for the page's life.
  world = { twoIsUp: true, twoCarries: true, boxTakes: 0, readTakes: 0, readsAt: 0, digest: `D${Math.random()}`, ...over };
  localStorage.clear();
  localStorage.setItem(`gloki.ballot.key.${ME}`, Buffer.from(secret).toString('hex'));
  log = [];
  const page = mount(() => H.useSecretVote(ISSUE, COMMUNITY));
  await flush();
  return page;
};
const sendOn = (v: SecretVote) => !!v.view && H.canCastSecretVote(v.view) && v.boxesReady;
/** As QVFlow does it on a press of Send. */
const press = async (v: SecretVote) => {
  const outcome = await B.castSecretVote(v.view!.state, COMMUNITY, [3, 1]).catch((err: Error) => err.name);
  await v.reread();
  return outcome;
};

test('a member who votes asks the nodes exactly what one who does not vote asks (H4-3, H9-1)', async () => {
  const asked = async (votes: boolean) => {
    const page = await open({});
    await pass(20);
    const from = at();
    log = [];
    if (votes) assert.equal(await press(page.value), 'sent');
    await pass(40);
    if (votes) assert.deepEqual(page.value.view?.mine?.choices, [3, 1]);
    page.unmount();
    const health = (l: { what: string }) => l.what.startsWith('health ');
    return {
      nodes: log.filter((l) => l.to === 'node').map((l) => `${l.s - from} ${l.what}`),
      boxes: log.filter((l) => l.to === 'box' && !health(l)).map((l) => l.what),
      health: log.filter(health).map((l) => `${l.s - from} ${l.what}`),
    };
  };
  const [quiet, voter] = [await asked(false), await asked(true)];
  assert.ok(quiet.nodes.length >= 4);
  assert.deepEqual(voter.nodes, quiet.nodes);
  // And the boxes get the ballot and nothing else (H9-4); the look at their health is on a timer, the same for both.
  assert.deepEqual(quiet.boxes, []);
  assert.deepEqual(voter.boxes, ['ballot one.test', 'ballot two.test']);
  assert.ok(quiet.health.length > 0);
  assert.deepEqual(voter.health, quiet.health);
});

test('while a box is away Send stays off, the note stays up, and the boxes are asked once a minute (H4-2, H9-2)', async () => {
  for (const boxTakes of [0, 5, 45]) {
    const page = await open({ twoIsUp: false, boxTakes, readTakes: 1 });
    let on = 0;
    let named = 0;
    await pass(300, () => { on += Number(sendOn(page.value)); named += Number(page.value.waitingFor.length > 0); });
    assert.equal(on, 0, `${boxTakes} s a question: Send was on`);
    assert.ok(named >= 300 - boxTakes - 5, `${boxTakes} s a question: the box was named for ${named} of 300 s`);
    const questions = log.filter((l) => l.what === 'digest two.test').length;
    assert.ok(questions >= 3 && questions <= 6, `asked ${questions} times in 5 minutes`);
    page.unmount();
  }
});

test('in the first seconds of a new vote the boxes are asked again soon, and Send comes on by itself (W2)', async () => {
  const page = await open({ readsAt: at() + 15 });
  const from = at();
  let on = -1;
  let truthful = 0;
  await pass(60, () => {
    if (on < 0 && sendOn(page.value)) on = at() - from;
    truthful += Number(on >= 0 || page.value.gettingReady);
  });
  assert.ok(on >= 15 && on <= 20, `Send came on after ${on} s`);
  assert.equal(truthful, 60);
  // And then nobody is asked again.
  assert.ok(log.filter((l) => l.what === 'digest two.test').length <= 5);
  page.unmount();
});

test('asking soon is for boxes that are getting ready, and not for ever (W2, H4-2)', async () => {
  const questions = () => log.filter((l) => l.what === 'digest two.test').length;
  // One is getting ready and the other is silent, or refuses the vote: once a minute, and named.
  for (const over of [{ twoIsUp: false }, { twoCarries: false }]) {
    const page = await open({ readsAt: at() + 1000, ...over });
    await pass(290, () => assert.equal(page.value.gettingReady, false));
    assert.equal(questions(), 5, JSON.stringify(over));
    assert.ok(page.value.waitingFor.includes(TWO));
    page.unmount();
  }
  // Boxes that never get to read it: a minute of asking soon, then once a minute, and named.
  const page = await open({ readsAt: at() + 1000 });
  await pass(290);
  assert.ok(questions() >= 14 && questions() <= 17, `asked ${questions()} times`);
  assert.equal(page.value.gettingReady, false);
  assert.deepEqual(page.value.waitingFor, [ONE, TWO]);
  page.unmount();
});

test('a member who tries to vote while the boxes get ready changes nothing about what is asked (W2)', async () => {
  const asked = async (presses: boolean) => {
    const page = await open({ readsAt: at() + 15 });
    const from = at();
    await pass(7);
    if (presses) assert.equal(await press(page.value), B.BOXES_UNCHECKED);
    await pass(40);
    page.unmount();
    return log.map((l) => `${l.s - from} ${l.to} ${l.what}`);
  };
  assert.deepEqual(await asked(true), await asked(false));
});

test('a press asks the boxes nothing, whatever they said; once both have answered it goes (H4-2, H9-2)', async () => {
  const page = await open({ twoIsUp: false });
  await pass(5);
  log = [];
  assert.equal(await press(page.value), B.BOXES_UNCHECKED);
  assert.deepEqual(log, []);
  world.twoIsUp = true;
  await pass(70);
  assert.ok(sendOn(page.value));
  assert.deepEqual(page.value.waitingFor, []);
  log = [];
  assert.equal(await press(page.value), 'sent');
  assert.deepEqual(log.map((l) => l.what), ['made', 'ballot one.test', 'ballot two.test']);
  page.unmount();
});

test('a box that is away is named within a minute, the same for a voter and for anyone else (release test R2-T2-1)', async () => {
  const page = await open({});
  await pass(5);
  assert.deepEqual(page.value.boxesAway, []);
  world.twoIsUp = false;
  await pass(61);
  assert.deepEqual(page.value.boxesAway, [TWO]);
  world.twoIsUp = true;
  await pass(61);
  assert.deepEqual(page.value.boxesAway, []);
  page.unmount();
});

test('a device that reaches no box at all keeps what it last knew, rather than call every box away (review, 31 December 2026)', async (t) => {
  t.after(() => { offline = false; });
  const page = await open({});
  await pass(5);
  assert.deepEqual(page.value.boxesAway, []);
  offline = true;
  await pass(61);
  assert.deepEqual(page.value.boxesAway, []);
  assert.equal(await B.boxesAway(), null);
  offline = false;
  world.twoIsUp = false;
  await pass(61);
  assert.deepEqual(page.value.boxesAway, [TWO]);
  page.unmount();
});

test('ballots the boxes took and could not hand in: the most any box carried, less those cast (release test R2-T2-1)', async (t) => {
  t.after(() => { carriedSays = {}; });
  carriedSays = {};
  assert.equal(await B.ballotsLost(LINK, 2), null, 'no box says');
  carriedSays = { 'one.test': 3, 'two.test': 1 };
  assert.equal(await B.ballotsLost(LINK, 1), 2);
  assert.equal(await B.ballotsLost(LINK, 5), 0);
});

test('"You voted" only for a ballot that is in, or that every box took while none is away (release test S3-T4-1, R2-T2-1)', () => {
  const mine = { choices: [1], code: 'c', page: null, sentAt: 100, by: 200, recorded: false, used: false };
  assert.equal(B.ballotIsIn(null, 150), false);
  assert.equal(B.ballotIsIn(mine, 250), true);
  assert.equal(B.ballotIsIn(mine, 250, [TWO]), false);
  assert.equal(B.ballotIsIn(mine, 250, null), false, 'not before the page has heard from the boxes');
  assert.equal(B.ballotIsIn({ ...mine, recorded: true }, 250, null), true);
  assert.equal(B.ballotStanding(mine, 250 + B.LEDGER_GRACE_SECONDS), 'late');
  assert.equal(B.ballotIsIn(mine, 250 + B.LEDGER_GRACE_SECONDS), false);
  assert.equal(B.ballotIsIn({ ...mine, sentAt: 0, by: 0 }, 150), false);
  assert.equal(B.ballotIsIn({ ...mine, recorded: true }, 9999, [TWO]), true);
  assert.equal(B.ballotIsIn({ ...mine, used: true }, 9999), true);
});

test('by hand, each box gets the text sealed to it, which it opens alone, and the text it only carries (release test R2-T2-2)', async () => {
  const page = await open({});
  await pass(5);
  assert.equal(await press(page.value), 'sent');
  const codes = await B.handInCodes(LINK, ME);
  // The text box one carries is sealed to box two, and the other way round.
  const carried = codes.filter((c) => !c.opens);
  assert.deepEqual(carried.map((c) => c.box).sort(), [ONE, TWO]);
  for (const c of carried) {
    const opener = codes.find((o) => o.opens && o.code === c.code);
    assert.ok(opener && opener.box !== c.box, `the text ${c.box} carries opens at the other box`);
  }
  page.unmount();
});

test('a reading that takes longer than the time between two readings still shows the vote (H4-9, S3-5)', async () => {
  for (const readTakes of [0, 14, 16, 40]) {
    const page = await open({ readTakes });
    await pass(readTakes + 2);
    assert.equal(page.value.status, 'on', `${readTakes} s a reading`);
    page.unmount();
  }
});

/** A page opened on a vote planned as secret, before an author sets it up; `tell` is what the page's own reading of the issue says. */
const openAwaiting = async (setUpIn: number, closesIn: number) => {
  await open({}).then((p) => p.unmount());
  linkedAt = at() + setUpIn;
  const from = at();
  const tell: AwaitedVote = { awaited: 'planned', closesAt: new Date(Date.now() + closesIn * 1000).toISOString() };
  log = [];
  const page = mount(() => H.useSecretVote(ISSUE, COMMUNITY, tell));
  await flush();
  const says = () => (page.value.status === 'off' ? H.setUpStanding(tell, page.value.noLinkAt) : page.value.status);
  return { page, says, since: () => at() - from, looks: () => log.filter((l) => l.what === 'link').length };
};

test('a page open since before the set-up gets the ballot by itself (N1)', async (t) => {
  t.after(() => { linkedAt = 0; });
  const { page, says, since, looks } = await openAwaiting(40, 80_000);
  assert.equal(says(), 'waiting');
  let on = -1;
  await pass(90, () => { if (on < 0 && page.value.status === 'on') on = since(); });
  assert.ok(on >= 40 && on <= 70, `the ballot came after ${on} s`);
  assert.ok(looks() <= 4, `looked ${looks()} times`);
  assert.ok(sendOn(page.value));
  page.unmount();
  // An open vote is not looked at again on a timer.
  linkedAt = Infinity;
  const plain = mount(() => H.useSecretVote(ISSUE, COMMUNITY));
  await flush();
  log = [];
  await pass(200);
  assert.equal(plain.value.status, 'off');
  assert.deepEqual(log, []);
  plain.unmount();
});

test('"never set up" is said only after a look made since the close, and never of a vote that was set up (N1)', async (t) => {
  t.after(() => { linkedAt = 0; linkFails = false; });
  // Set up while the page slept (its looks did not run): at the close it finds the ballot, and says nothing false on the way.
  const seen = new Set<string>();
  const globals = globalThis as unknown as { document?: { visibilityState: string } };
  globals.document = { visibilityState: 'hidden' };
  t.after(() => { delete globals.document; });
  const slept = await openAwaiting(40, 100);
  await pass(99, () => seen.add(slept.says()));
  assert.deepEqual([...seen], ['waiting']);
  mock.timers.setTime(Date.now() + 3000);
  seen.add(slept.says());
  await pass(5, () => seen.add(slept.says()));
  assert.equal(slept.says(), 'on');
  assert.ok(seen.has('reading') && !seen.has('never'), [...seen].join());
  slept.page.unmount();
  delete globals.document;

  // Never set up: said just after the close, and it stays through a look that fails.
  const never = await openAwaiting(Infinity, 100);
  await pass(99);
  assert.equal(never.says(), 'waiting');
  await pass(3);
  assert.equal(never.says(), 'never');
  linkFails = true;
  await pass(60);
  assert.equal(never.says(), 'never');
  never.page.unmount();
  linkFails = false;

  // The issue cannot be read at the close: that is said, not a guess, and it mends by itself.
  const unread = await openAwaiting(40, 50);
  await pass(35);
  linkFails = true;
  await pass(14);
  assert.equal(unread.says(), 'waiting');
  await pass(3);
  assert.equal(unread.says(), 'error');
  linkFails = false;
  await pass(16);
  assert.equal(unread.says(), 'on');
  unread.page.unmount();
});

test('the close is judged by the corrected clock, not the phone\'s own (H8-8)', async (t) => {
  t.after(() => setClockOffset(0));
  // This phone runs two days behind: the vote it would call open closed yesterday.
  setClockOffset(2 * 86_400_000);
  const page = await open({});
  assert.notEqual(page.value.view?.phase, 'open');
  page.unmount();
  // This one runs two days ahead: by its own clock the time for counting is over, and the page would stop reading.
  setClockOffset(-2 * 86_400_000);
  mock.timers.setTime(Date.now() + 2 * 86_400_000);
  const ahead = await open({});
  assert.equal(ahead.value.view?.phase, 'open');
  assert.ok(Math.abs(ahead.value.view!.readAt - T0) < 86_400);
  assert.ok(Math.abs(ahead.value.view!.state.readAt - T0) < 86_400);
  ahead.unmount();
});

test('a voter list that names someone twice is shown as a vote not to trust, not as one that cannot be reached (H2-3)', async () => {
  const roll = record.commitments;
  record.commitments = [roll[0], roll[1], roll[2], roll[2]];
  const page = await open({});
  record.commitments = roll;
  assert.equal(page.value.status, 'on');
  assert.equal(page.value.view?.poll.safe, false);
  assert.equal(sendOn(page.value), false);
  page.unmount();
});

test('browser storage that refuses a write does not hide the vote (H4-14)', async () => {
  const storage = memoryStorage();
  const page = await (async () => {
    world = { ...world, twoIsUp: true, boxTakes: 0, readTakes: 0 };
    globalThis.localStorage = Object.assign(Object.create(storage) as Storage, {
      getItem: (k: string) => storage.getItem(k),
      setItem: () => { throw new DOMException('full', 'QuotaExceededError'); },
    });
    return mount(() => H.useSecretVote(ISSUE, COMMUNITY));
  })();
  await pass(3);
  assert.equal(page.value.status, 'on');
  page.unmount();
  globalThis.localStorage = storage;
});

test('Send that is off for a reason nothing else names says which (H4-13)', () => {
  const retry = no as unknown as () => Promise<void>;
  type Asked = Parameters<typeof H.sendWaitsFor>[0];
  const view = { phase: 'open', mine: null, enrolment: 'here', poll: { safe: true }, crowd: { peers: 3 } } as unknown as NonNullable<Asked['view']>;
  const ask = (over: Partial<Asked>) => H.sendWaitsFor({ view, voters: { status: 'ready', retry }, boxesReady: true, waitingFor: [], ...over });
  assert.equal(ask({}), null);
  assert.equal(ask({ boxesReady: false }), 'checking');
  assert.equal(ask({ boxesReady: false, waitingFor: [TWO] }), 'boxes');
  assert.equal(ask({ view: { ...view, crowd: null } }), 'voters');
  assert.equal(ask({ view: { ...view, crowd: null }, voters: { status: 'unknown', retry } }), 'voters-unknown');
  // The notice at the top says why.
  assert.equal(ask({ view: { ...view, crowd: null, enrolment: 'elsewhere' } }), null);
});
