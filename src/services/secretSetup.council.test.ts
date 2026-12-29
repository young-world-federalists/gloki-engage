// Starting a vote and setting its secret ballot up, when something else happens
// meanwhile: a box refuses, the page is cut off, another tab or author is faster.
// The app's own code, with the node, the boxes and the proof library replaced.
//   node --test src/services/secretSetup.council.test.ts
import { readFileSync } from 'node:fs';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from './pilot/real/stubbed.testSupport.ts';
import { commitmentOfKey, newVoterSecret, voterIdentityFor } from './ballot/identity.ts';
import type { VotePlan } from '../types/pathway';

const ME = `0x${'a'.repeat(40)}`;
const OTHER = `0x${'b'.repeat(40)}`;
const COMMUNITY = `0x${'c'.repeat(64)}`;
const [ONE, TWO] = ['https://one.test', 'https://two.test'];
const NODE = 'https://node.test';
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const secs = (iso: string) => Math.floor(Date.parse(iso) / 1000);

globalThis.localStorage = memoryStorage();

const voters = [ME, OTHER, `0x${'d'.repeat(40)}`];
const papers = voters.map((agent) => {
  const [x, y] = voterIdentityFor(newVoterSecret(), COMMUNITY, 0).publicKey;
  return { agent, x, y };
});

interface Ballot { subject: string; roll: string[]; polls: Record<string, unknown>[] }
let props: Record<string, string>;
let stage: string;
let openBallots: Record<string, unknown>;
let ballots: Record<string, Ballot>;
let calls: string[];
let serve: Record<string, number>;
/** Runs when the poll was opened, before the link is stored. */
let meanwhile: () => void;
/** What the write of the link does: stores it, loses the answer after storing it, or fails before. */
let linkWrite: 'ok' | 'lost' | 'fails';

beforeEach(() => {
  localStorage.clear();
  props = {}; stage = 'vote'; openBallots = {}; ballots = {}; calls = []; meanwhile = () => {}; linkWrite = 'ok';
  serve = { [ONE]: 200, [TWO]: 200 };
});

globalThis.fetch = (async (url: URL) => {
  calls.push(`serve ${new URL(url).host}`);
  return new Response('{}', { status: serve[new URL(url).origin] });
}) as typeof fetch;

const set = (key: string, value: string) => { props[key] = value; };
type Call = { method: { name: string; values: Record<string, string> } };
const api = {
  contractRead: async ({ method }: Call) => {
    if (method.name === 'get_properties') return { ...props };
    if (method.name === 'get_stage') return stage;
    if (method.name === 'is_members_only') return true;
    if (method.name === 'get_allocations') return openBallots;
    throw new Error(method.name);
  },
  contractWrite: async ({ method }: Call) => {
    const { key, value } = method.values;
    calls.push(`set ${key}`);
    if (key === 'secret_ballot') {
      if (linkWrite === 'fails') throw new Error('Failed to fetch');
      set(key, value);
      if (linkWrite === 'lost') throw new Error('Failed to fetch');
      return;
    }
    set(key, value);
  },
};
let made = 0;
const ibc = {
  currentAgent: () => ME,
  deploy: async ({ args }: { args: { subject_: string } }) => {
    calls.push('deploy');
    const id = `0x${String(++made).padStart(64, '0')}`;
    ballots[id] = { subject: args.subject_, roll: [], polls: [] };
    return id;
  },
  publicRead: async (_: unknown, id: string, method: string, values: { poll_id: number }) => {
    const b = ballots[id];
    if (method === 'subject') return b.subject;
    if (method === 'get_roll_commitments') return b.roll;
    if (method === 'poll_count') return String(b.polls.length);
    if (method === 'get_poll') return b.polls[values.poll_id - 1];
    throw new Error(method);
  },
  write: async (id: string, method: string, v: Record<string, never[]> & { times: number[]; credits: number }) => {
    calls.push(method);
    const b = ballots[id];
    if (method === 'add_voters') {
      (v.key_xs as string[]).forEach((x, i) => b.roll.push(commitmentOfKey(BigInt(x), BigInt((v.key_ys as string[])[i])).toString()));
      return '0';
    }
    b.polls.push({ kind: v.kind, labels: v.labels, credits: String(v.credits), closes_at: String(v.times[0]), timelock: v.timelock });
    meanwhile();
    return String(b.polls.length);
  },
};

type Link = { contract: string; poll: number };
const { startSecretVote } = await loadStubbed<{ startSecretVote: (s: string, k: string, setup: unknown) => Promise<Link> }>('./secretVote.ts', import.meta.url, {
  '/api': api,
  '/dataMode': { isDemoDataMode: () => false },
  '/ibc': ibc,
  '/contractSources': { SECRET_BALLOT: {} },
  '/glokiEngageCommunity': { getBallotPapers: async () => papers, registerBallotPaper: async () => {} },
  '/ballot/index': {
    beaconChainOf: () => ({ hash: 'chain' }), isHandinKey: () => true, trimBoxUrl: (u: string) => u,
    firstRoundFrom: (_: unknown, at: number) => at, roundTime: (_: unknown, round: number) => round, SEAL_MARGIN_SECONDS: 60,
  },
}, { VITE_BALLOT_NETWORK: JSON.stringify({ chain: {}, boxes: [{ url: ONE, key: 'k' }, { url: TWO, key: 'k' }] }) });
const plans = await import('./contracts/issuePlan.ts');
const { SetUpStopped, everyBoxAgrees, closeFits, madeBallot, keepMadeBallot, noteStarted, wasCutOff } = await import('./contracts/ballotSetup.ts');
const { votePlanValue, parseVotePlan, shownStage, votePlanFor } = await import('./pathway/plan.ts');
const { withVoteLock, runSetUp, setUpCard, setUpRun } = await import('./setupRuns.ts');

const planOf = (over: Partial<VotePlan> = {}): VotePlan => ({
  v: 1, mode: 'secret', rules: { needsBacker: true, close: 'fixed', resultsAfterVoting: true },
  closesAt: inHours(72), setAt: inHours(-1), setBy: ME, ballot: ['1', '2'], leftOff: [], changes: [], ...over,
} as VotePlan);
const stored = (): VotePlan => {
  const read = parseVotePlan(props.vote_plan);
  assert.equal(read.kind, 'plan');
  return (read as { plan: VotePlan }).plan;
};
const setUp = (closesAt: string, labels = ['1', '2']) =>
  startSecretVote(NODE, ME, { initiativeId: 'issue', communityId: COMMUNITY, voters, labels, credits: 100, closesAt: secs(closesAt) });
const stopped = (why: string, box?: string) => (err: unknown) => {
  assert.ok(err instanceof SetUpStopped, String(err));
  assert.equal(err.why, why);
  if (box) assert.deepEqual(err.boxes, [box]);
  return true;
};
const count = (what: string) => calls.filter((c) => c === what).length;
const LINK = JSON.stringify({ contract: `0x${'9'.repeat(64)}`, server: NODE, agent: OTHER, poll: 1 });

// ─── The boxes (H4-1) ───────────────────────────────────────────────────────

test('every box agrees before the poll is opened, and the link comes last', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  const link = await setUp(plan.closesAt!);
  assert.deepEqual(calls, ['deploy', 'serve one.test', 'serve two.test', 'add_voters', 'open_poll', 'set secret_ballot']);
  assert.equal(JSON.parse(props.secret_ballot).contract, link.contract);
  assert.equal(madeBallot('issue', ME), null);
});

test('a box that refuses stops the set-up: nothing is linked, no poll is opened, and the box is named', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  serve[TWO] = 403;
  await assert.rejects(setUp(plan.closesAt!), stopped('boxNotAllowed', TWO));
  assert.equal(props.secret_ballot, undefined);
  assert.equal(count('open_poll'), 0);
  // Its keeper allows the organizer: the next try goes on with the ballot that is there.
  serve[TWO] = 200;
  await setUp(plan.closesAt!);
  assert.equal(count('deploy'), 1);
  assert.equal(count('add_voters'), 1);
  assert.ok(props.secret_ballot);
});

test('a definite no is told from a slow box', async () => {
  const said = (status: number) => Promise.resolve({ ok: status === 200, status });
  const never = new Promise<{ ok: boolean; status: number }>(() => {});
  // The refusal is said at once, though the other box has not answered.
  await assert.rejects(everyBoxAgrees([ONE, TWO], [never, said(409)], () => never, 0), stopped('boxFull', TWO));
  await assert.rejects(everyBoxAgrees([ONE, TWO], [said(200), said(0)], () => said(502), 0), stopped('boxSilent', TWO));
  await assert.rejects(everyBoxAgrees([ONE, TWO], [said(200), said(0)], () => said(403), 0), stopped('boxNotAllowed', TWO));
  // Busy for a moment, then yes.
  await everyBoxAgrees([ONE, TWO], [said(200), said(429)], () => said(200), 0);
});

// ─── Cut off (H3-4), and the time left (S3-4) ───────────────────────────────

test('a set-up cut off after the poll opened is finished, not made again', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  linkWrite = 'fails';
  await assert.rejects(setUp(plan.closesAt!), /Failed to fetch/);
  const kept = madeBallot('issue', ME);
  assert.equal(kept?.closesAt, secs(plan.closesAt!));
  linkWrite = 'ok';
  const link = await setUp(plan.closesAt!);
  assert.equal(link.contract, kept?.contract);
  assert.equal(link.poll, 1);
  assert.equal(count('deploy'), 1);
  assert.equal(count('open_poll'), 1);
});

test('an unfinished set-up is its organizer\'s own: another person in this browser neither sees nor goes on with it', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  linkWrite = 'fails';
  await assert.rejects(setUp(plan.closesAt!));
  noteStarted('issue', ME, true);
  assert.ok(madeBallot('issue', ME));
  assert.equal(madeBallot('issue', OTHER), null);
  assert.equal(wasCutOff('issue', OTHER), false);
  keepMadeBallot('issue', OTHER, null);
  noteStarted('issue', OTHER, false);
  assert.ok(madeBallot('issue', ME.toUpperCase().replace('0X', '0x')) && wasCutOff('issue', ME));
});

test('records kept by issue alone: a ballot goes to the organizer it names, a bare time to nobody', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  linkWrite = 'fails';
  await assert.rejects(setUp(plan.closesAt!));
  const old = 'gloki.secretSetup.made.issue';
  localStorage.setItem(old, JSON.stringify(madeBallot('issue', ME)));
  localStorage.removeItem(`${old}.${ME}`);
  localStorage.setItem('gloki.secretSetup.issue', '1766000000000');
  assert.equal(madeBallot('issue', OTHER), null);
  assert.equal(wasCutOff('issue', ME), false);
  // Another person's end of a set-up leaves it; its own organizer goes on with it, and it is gone then.
  keepMadeBallot('issue', OTHER, null);
  linkWrite = 'ok';
  await setUp(plan.closesAt!);
  assert.equal(count('deploy'), 1);
  assert.equal(localStorage.getItem(old), null);
  noteStarted('issue', ME, true);
  assert.equal(localStorage.getItem('gloki.secretSetup.issue'), null);
  assert.equal(wasCutOff('issue', ME), true);
});

test('what was made is not used again when the voter list has changed', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  linkWrite = 'fails';
  await assert.rejects(setUp(plan.closesAt!));
  ballots[madeBallot('issue', ME)!.contract].roll.reverse();
  linkWrite = 'ok';
  await setUp(plan.closesAt!);
  assert.equal(count('deploy'), 2);
});

test('an answer lost after the link was stored is not a failure', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  linkWrite = 'lost';
  const link = await setUp(plan.closesAt!);
  assert.equal(JSON.parse(props.secret_ballot).contract, link.contract);
});

test('no poll is opened with too little time left, and a later close goes on with the same ballot', async () => {
  set('vote_plan', votePlanValue(planOf({ closesAt: inHours(0.05) })));
  await assert.rejects(setUp(inHours(0.05)), stopped('tooSoon'));
  assert.equal(count('open_poll'), 0);
  await setUp(inHours(30));
  assert.equal(count('deploy'), 1);
  // The ten minutes count from the press, whenever the card was opened.
  const now = Date.parse('2027-01-04T10:12:00Z');
  assert.equal(closeFits(secs('2027-01-04T10:15:00Z'), now), false);
  assert.equal(closeFits(secs('2027-01-04T10:23:00Z'), now), true);
});

test('more solutions than a secret ballot holds: refused before anything is made (H3-6)', async () => {
  await assert.rejects(setUp(inHours(72), Array.from({ length: 65 }, (_, i) => String(i + 1))), stopped('tooMany'));
  assert.deepEqual(calls, []);
});

// ─── Someone else was at work (H3-3, S3-1) ──────────────────────────────────

test('the plan gets the poll\'s closing time before the link, so the vote is not shown as over while it is open', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  meanwhile = () => set('vote_plan', votePlanValue({ ...plan, closesAt: inHours(24) }));
  await setUp(plan.closesAt!);
  assert.equal(secs(stored().closesAt!), secs(plan.closesAt!));
  assert.deepEqual(calls.slice(-2), ['set vote_plan', 'set secret_ballot']);
  assert.equal(shownStage('vote', props, Date.now() + 48 * 3600_000), 'vote');
});

test('a ballot linked meanwhile is never replaced, and its votes are not taken for open ones', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  meanwhile = () => { set('secret_ballot', LINK); openBallots = { 'ballot-1': {} }; };
  await assert.rejects(setUp(inHours(30)), stopped('alreadySetUp'));
  assert.equal(props.secret_ballot, LINK);
  assert.deepEqual(stored(), plan);
  // And a set-up pressed later, on a page that has not heard, makes nothing.
  calls = [];
  await assert.rejects(setUp(inHours(30)), stopped('alreadySetUp'));
  assert.deepEqual(calls, []);
});

test('a vote made open, or a ballot changed, while its secret ballot was being set up is not linked', async () => {
  const plan = planOf();
  for (const [why, over] of [['nowOpen', { mode: 'open' }], ['changed', { ballot: ['1', '2', '3'] }]] as const) {
    localStorage.clear();
    set('vote_plan', votePlanValue(plan));
    meanwhile = () => set('vote_plan', votePlanValue({ ...plan, ...over } as VotePlan));
    await assert.rejects(setUp(plan.closesAt!), stopped(why));
    assert.equal(props.secret_ballot, undefined);
  }
});

test('an open ballot sent meanwhile is not set aside', async () => {
  const plan = planOf();
  set('vote_plan', votePlanValue(plan));
  openBallots = { [OTHER]: { 1: 4 } };
  await assert.rejects(setUp(plan.closesAt!), stopped('votedFirst'));
  assert.equal(props.secret_ballot, undefined);
});

test('once a secret ballot is linked, no plan write goes through', async () => {
  set('vote_plan', votePlanValue(planOf()));
  set('secret_ballot', LINK);
  const refused = { why: 'alreadySetUp' };
  await assert.rejects(plans.saveOpenVote(NODE, ME, 'issue'), refused);
  await assert.rejects(plans.saveSecretClose(NODE, ME, 'issue', inHours(24)), refused);
  await assert.rejects(plans.saveBallotOnce(NODE, ME, 'issue', { ballot: ['1'], leftOff: [] }, inHours(0)), refused);
  assert.deepEqual(calls, []);
});

test('a vote planned as secret can be made open while no ballot is linked, with its new close in one write (H4-6)', async () => {
  set('vote_plan', votePlanValue(planOf({ closesAt: inHours(-5), setAt: inHours(-60) })));
  const closesAt = inHours(48);
  await plans.makeVoteOpen(NODE, ME, 'issue', closesAt);
  assert.deepEqual(calls, ['set vote_plan']);
  assert.equal(stored().mode, 'open');
  assert.equal(stored().closesAt, closesAt);
  // It counts as the issue's plan, though its start was never recorded and is over a day old.
  assert.equal(votePlanFor(props, 'vote').kind, 'plan');
  assert.equal(shownStage('vote', props), 'vote');
  // Once a ballot is linked it stays secret.
  set('vote_plan', votePlanValue(planOf()));
  set('secret_ballot', LINK);
  await assert.rejects(plans.makeVoteOpen(NODE, ME, 'issue', closesAt), { why: 'alreadySetUp' });
  assert.equal(stored().mode, 'secret');
});

// ─── Two people start the vote (H7-1) ───────────────────────────────────────

test('a sheet left open does not rewrite a vote that is running', async () => {
  const theirs = planOf({ setBy: OTHER, mode: 'open' });
  set('vote_plan', votePlanValue(theirs));
  await assert.rejects(plans.saveVotePlan(NODE, ME, 'issue', planOf({ closesAt: inHours(24) })), { why: 'alreadyMoved' });
  assert.deepEqual(stored(), theirs);
  // Before the Vote it is written, and says what it replaced.
  stage = 'proposals';
  assert.equal(await plans.saveVotePlan(NODE, ME, 'issue', planOf()), votePlanValue(theirs));
});

test('two starts at the same moment: the plan of the one whose move went through stands', async () => {
  const mine = planOf({ mode: 'open', closesAt: inHours(48) });
  const theirs = planOf({ mode: 'open', setBy: OTHER, setAt: inHours(-0.5) });
  // Theirs was written over mine, and my move went through: mine is put back.
  set('vote_plan', votePlanValue(theirs));
  assert.equal(await plans.settleStart(NODE, ME, 'issue', mine, null, true), 'mine');
  assert.deepEqual(stored(), mine);
  // Mine was written over theirs, and their move went through: theirs is put back.
  set('vote_plan', votePlanValue(mine));
  set('stage_log', JSON.stringify([{ stage: 'vote', at: inHours(0), by: OTHER }]));
  assert.equal(await plans.settleStart(NODE, ME, 'issue', mine, votePlanValue(theirs), false), 'other');
  assert.deepEqual(stored(), theirs);
});

test('"Check again" takes a start for this person\'s own only when it is', async () => {
  const mine = planOf({ mode: 'open' });
  set('vote_plan', votePlanValue(mine));
  assert.equal(await plans.settleStart(NODE, ME, 'issue', mine, null, false), 'mine');
  stage = 'proposals';
  assert.equal(await plans.settleStart(NODE, ME, 'issue', mine, null, false), 'none');
});

// ─── One at a time ──────────────────────────────────────────────────────────

test('a set-up that went through never looks unfinished, and offers no button (W1)', async () => {
  noteStarted('done-issue', ME, true);
  assert.equal(await runSetUp('done-issue', async () => {}), true);
  // The moment the card is drawn again: the note of the start is still there, and the issue is not read again yet.
  assert.equal(setUpCard(setUpRun('done-issue'), false, wasCutOff('done-issue', ME)), 'done');
  noteStarted('done-issue', ME, false);
  assert.equal(setUpCard(setUpRun('done-issue'), false, false), 'done');
  const idle = { step: null, error: null };
  assert.equal(setUpCard(idle, false, true), 'cutOff');
  assert.equal(setUpCard(idle, null, true), 'ready');
  assert.equal(setUpCard({ ...idle, error: new Error() }, false, true), 'ready');
  assert.equal(setUpCard(idle, true, true), 'busy');
  assert.equal(setUpCard({ step: 'linking', error: null }, false, true), 'busy');
  // The card has its buttons only below the place where `done` leaves.
  const card = readFileSync(new URL('../components/collaboration/flows/voting/SecretVoteOrganizer.tsx', import.meta.url), 'utf8');
  const leaves = card.indexOf("if (card === 'done')");
  assert.ok(leaves > 0 && leaves < card.indexOf('void setUp()') && leaves < card.indexOf('<MakeOpenVote'));
});

test('a second set-up of the same vote is refused while one runs, and the run is kept for a card that comes back', async () => {
  let end: () => void = () => {};
  const first = runSetUp('issue', (onStep) => { onStep('boxes'); return new Promise<void>((r) => { end = r; }); });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(setUpRun('issue').step, 'boxes');
  await assert.rejects(withVoteLock('issue', async () => 1), stopped('running'));
  assert.equal(await withVoteLock('another', async () => 1), 1);
  end();
  assert.equal(await first, true);
  assert.deepEqual(setUpRun('issue'), { step: null, error: null, done: true });
  // How it failed is kept too.
  assert.equal(await runSetUp('issue', async () => { throw new SetUpStopped('boxSilent', 'x', [TWO]); }), false);
  assert.ok(setUpRun('issue').error instanceof SetUpStopped);
  assert.equal(await withVoteLock('issue', async () => 2), 2);
});
