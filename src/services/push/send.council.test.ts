// What a member's acts send (onWrite.ts, send.ts): the rules with the app
// replaced, the front that calls them, and that voting and backing send nothing.
//   npm run test:council
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed } from '../pilot/real/stubbed.testSupport.ts';
import { deriveKeys, slotFor, unseal, type PushKeys } from './seal.ts';
import type { RuleDeps } from './send.ts';
import { readFileSync } from 'node:fs';
import type { IssueRef, IssueWrite } from './onWrite.ts';
import type { VotePlan } from '../../types/pathway';

const HOUR = 3600;
const NOW = Date.parse('2026-12-26T12:00:00Z') / 1000;
const ISSUE = `0x${'1'.repeat(64)}`;
const COMMUNITY = `0x${'2'.repeat(64)}`;
const HOST = { server: 'https://node.test', agent: `0x${'a'.repeat(40)}` };
const REF: IssueRef = { issueId: ISSUE, host: HOST, communityId: COMMUNITY };
const RELAY = 'https://relay.test';

type Call = { method: string; path: string; body: Record<string, unknown> };
const calls: Call[] = [];
let relayDoes: 'answer' | 'throw' | 'hang' = 'answer';
/** What to say next instead, to the requests this returns a status for. */
let refuse: (call: Call) => number | undefined = () => undefined;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  calls.push({ method: init.method!, path: url.replace(RELAY, ''), body: JSON.parse(String(init.body)) });
  if (relayDoes === 'throw') throw new TypeError('down');
  if (relayDoes === 'hang') await new Promise(() => {});
  const status = refuse(calls.at(-1)!);
  if (status) return new Response('{"ok":false}', { status });
  return new Response('{"ok":true}');
}) as typeof fetch;

let pass = 'the-pass';
const front = await loadStubbed<typeof import('./onWrite.ts')>('./onWrite.ts', import.meta.url, {
  '/dataMode': { isDemoDataMode: () => false },
  '/glokiEngageCommunity': { NO_PASS: 'none', issuePass: async () => pass },
  '/store': { get: async () => ({ reg: 'R'.repeat(22) }) },
}, { VITE_PUSH_RELAY: `${RELAY}/`, VITE_PUSH_RELAY_KEY: 'key' });
const { createRules, RETRY } = (await import('./send.ts')) as typeof import('./send.ts');

let keys: PushKeys;
beforeEach(async () => {
  calls.length = 0;
  relayDoes = 'answer';
  refuse = () => undefined;
  RETRY.waitsMs = [1, 1, 1];
  pass = 'the-pass';
  keys = await deriveKeys('the-pass', COMMUNITY);
});

function app(over: Partial<RuleDeps> = {}) {
  return createRules({
    keysFor: async () => keys,
    ownReg: async () => 'mine',
    readIssue: async () => ({ stage: 'proposals', plan: null }),
    pollClose: async () => null,
    needsBacker: () => true,
    now: () => NOW * 1000,
    ...over,
  });
}

const iso = (s: number) => new Date(s * 1000).toISOString();
const plan = (close: number, over: Partial<VotePlan> = {}) => ({
  v: 1, mode: 'open', rules: { needsBacker: true, close: 'fixed', resultsAfterVoting: true },
  closesAt: iso(close), setAt: iso(NOW), setBy: HOST.agent, ballot: ['1'], leftOff: [], changes: [], ...over,
}) as VotePlan;
const act = (method: string, values: Record<string, unknown>): IssueWrite => ({ ...REF, method, values });
const planWrite = (p: VotePlan) => act('set_property', { key: 'vote_plan', value: JSON.stringify(p) });
const move = (stage: string) => act('set_stage', { stage });
/** A secret vote that opened with the page still there: the relay's own opening is taken back. */
const OPENED_SECRET = ['cancel', 'later 3', 'later 4', 'later 5', 'now 3'];
const linkWrite = act('set_property', { key: 'secret_ballot', value: '{}' });

/** What the relay was asked, with the sealed messages opened. */
async function sent() {
  return Promise.all(calls.map(async ({ method, path, body }) => {
    if (method === 'DELETE') return { cancel: body.slot };
    const msg = await unseal(keys, String(body.sealed));
    return { c: msg.c, at: body.at, e: msg.e, i: msg.i, except: body.except, gap: body.gap, path };
  }));
}
const codes = async () => (await sent()).map((s) => ('cancel' in s ? 'cancel' : s.at === undefined ? `now ${s.c}` : `later ${s.c}`)).sort();

test('raising an issue tells the community, leaving this device out', async () => {
  await app().created(REF);
  const [only] = await sent();
  assert.deepEqual(only, { c: 1, at: undefined, e: undefined, i: [HOST.server, HOST.agent, ISSUE], except: 'mine', gap: 1800, path: '/v1/send' });
});

test('a new solution sends only while a solution needs a backer', async () => {
  await app({ needsBacker: () => false }).write(act('add_proposal', { text: 'x' }));
  assert.equal(calls.length, 0);
  await app().write(act('add_proposal', { text: 'free words' }));
  assert.deepEqual(await codes(), ['now 2']);
  assert.equal((await sent())[0].gap, 21600);
});

test('a community that sends nothing sends nothing', async () => {
  const rules = app({ keysFor: async () => null });
  await rules.created(REF);
  await rules.write(move('vote'));
  await rules.write(move('mandate'));
  assert.equal(calls.length, 0);
});

test('an open vote: the plan says nothing, the move announces it and sets both reminders', async () => {
  const rules = app();
  const close = NOW + 120 * HOUR;
  await rules.write(planWrite(plan(close)));
  assert.equal(calls.length, 0);
  await rules.write(move('vote'));
  assert.deepEqual(await codes(), ['later 4', 'later 5', 'now 3']);
  const all = await sent();
  const soon = all.find((s) => 'c' in s && s.c === 4)!;
  assert.equal((soon as { at: number }).at, close - 24 * HOUR);
  assert.equal((soon as { e: number }).e, close);
  assert.equal((soon as { except?: string }).except, undefined);
  // The ballot checked again after the move changes no time: nothing more.
  calls.length = 0;
  await rules.write(planWrite(plan(close, { ballotAt: iso(NOW + 5) })));
  assert.equal(calls.length, 0);
});

test('a vote shorter than 36 hours gets no "closes tomorrow"', async () => {
  const rules = app();
  await rules.write(planWrite(plan(NOW + 30 * HOUR)));
  await rules.write(move('vote'));
  assert.deepEqual(await codes(), ['later 5', 'now 3']);
});

test('a page reloaded between the plan and the move reads the plan again', async () => {
  const close = NOW + 48 * HOUR;
  await app({ readIssue: async () => ({ stage: 'vote', plan: plan(close) }) }).write(move('vote'));
  assert.deepEqual(await codes(), ['later 4', 'later 5', 'now 3']);
});

test('a later closing time sets the reminders again, without announcing', async () => {
  const change = (to: number) => plan(NOW + 30 * HOUR, { changes: [{ at: iso(NOW), by: HOST.agent, closesAt: iso(to) }] });
  await app().write(planWrite(change(NOW + 30 * HOUR + 60)));
  assert.deepEqual(await codes(), ['later 4', 'later 5']);
  calls.length = 0;
  // Less than 25 hours away: the old reminder is taken back.
  await app().write(planWrite(plan(NOW + 10 * HOUR, { changes: [{ at: iso(NOW), by: HOST.agent, closesAt: iso(NOW + 20 * HOUR) }] })));
  assert.deepEqual(await codes(), ['cancel', 'later 5']);
  assert.equal((await sent()).find((s) => 'cancel' in s)!.cancel, await slotFor(keys, ISSUE, 4));
});

test('a secret vote is announced when its ballot is linked, with the poll’s own time', async () => {
  const close = NOW + 72 * HOUR;
  const rules = app({ pollClose: async () => close });
  await rules.write(planWrite(plan(NOW + 48 * HOUR, { mode: 'secret' })));
  await rules.write(move('vote'));
  assert.equal(calls.length, 0);
  await rules.write(linkWrite);
  assert.deepEqual(await codes(), OPENED_SECRET);
  assert.ok((await sent()).every((s) => 'cancel' in s || s.e === close));
});

test('a secret vote is announced only once the boxes carry it', async () => {
  let carried!: () => void;
  const waiting = new Promise<void>((resolve) => { carried = resolve; });
  const rules = app({ pollClose: async () => NOW + 72 * HOUR, boxesCarry: () => waiting });
  await rules.write(planWrite(plan(NOW + 48 * HOUR, { mode: 'secret' })));
  await rules.write(move('vote'));
  const linked = rules.write(linkWrite);
  await new Promise((resolve) => setTimeout(resolve, 20));
  // Safe at the relay already, should the organizer close the page now: both reminders, and the
  // opening itself a little later than the page would wait.
  assert.deepEqual(await codes(), ['later 3', 'later 4', 'later 5']);
  const held = (await sent()).find((s) => 'c' in s && s.c === 3) as { at: number; e: number; except?: string };
  assert.equal(held.at, NOW + 240);
  assert.equal(held.e, NOW + 72 * HOUR);
  assert.equal(held.except, undefined);
  carried();
  await linked;
  assert.deepEqual(await codes(), OPENED_SECRET);
  // Sent first, taken back after; and both are one message, so a device shows one notice.
  assert.deepEqual(calls.slice(-2).map((c) => c.method), ['POST', 'DELETE']);
  assert.equal(calls.at(-1)!.body.slot, await slotFor(keys, ISSUE, 3));
  const opened = await Promise.all(calls.filter((c) => c.body.sealed).map((c) => unseal(keys, String(c.body.sealed))));
  assert.equal(new Set(opened.filter((m) => m.c === 3).map((m) => m.n)).size, 1);
});

test('a failed box check does not stop the notice', async () => {
  const rules = app({ pollClose: async () => NOW + 72 * HOUR, boxesCarry: async () => { throw new Error('down'); } });
  await rules.write(planWrite(plan(NOW + 48 * HOUR, { mode: 'secret' })));
  await rules.write(move('vote'));
  await rules.write(linkWrite);
  assert.deepEqual(await codes(), OPENED_SECRET);
});

test('a page that wakes after the relay has said it does not say it again', async () => {
  let now = NOW;
  const rules = app({ now: () => now * 1000, pollClose: async () => NOW + 72 * HOUR, boxesCarry: async () => { now += 3600; } });
  await rules.write(linkWrite);
  assert.deepEqual(await codes(), ['later 3', 'later 4', 'later 5']);
});

test('a closing time that can be read only after the wait still gets its reminders', async () => {
  const answers = [null, NOW + 72 * HOUR];
  await app({ pollClose: async () => answers.shift() ?? null, boxesCarry: async () => {} }).write(linkWrite);
  assert.deepEqual(await codes(), ['cancel', 'cancel', ...OPENED_SECRET]);
  assert.equal((await sent()).filter((s) => 'c' in s && s.at === undefined && s.e === NOW + 72 * HOUR).length, 1);
});

test('a secret plan made open is announced then', async () => {
  const rules = app();
  await rules.write(planWrite(plan(NOW + 48 * HOUR, { mode: 'secret' })));
  await rules.write(move('vote'));
  await rules.write(planWrite(plan(NOW + 48 * HOUR)));
  assert.deepEqual(await codes(), ['later 4', 'later 5', 'now 3']);
  calls.length = 0;
  // The same after a reload: the issue says it is at the Vote.
  await app({ readIssue: async () => ({ stage: 'vote', plan: null }) }).write(planWrite(plan(NOW + 48 * HOUR)));
  assert.deepEqual(await codes(), ['later 4', 'later 5', 'now 3']);
});

test('a close beyond what the relay keeps takes the old notices back', async () => {
  const rules = app();
  await rules.write(planWrite(plan(NOW + 120 * HOUR)));
  await rules.write(move('vote'));
  calls.length = 0;
  const far = NOW + 40 * 24 * HOUR;
  await rules.write(planWrite(plan(NOW + 120 * HOUR, { changes: [{ at: iso(NOW), by: HOST.agent, closesAt: iso(far) }] })));
  assert.deepEqual(await codes(), ['cancel', 'cancel']);
  assert.deepEqual(calls.map((c) => c.body.slot).sort(), [await slotFor(keys, ISSUE, 4), await slotFor(keys, ISSUE, 5)].sort());
});

test('the app and the relay have the same limit for how far ahead a message may be', () => {
  const [relay, send] = ['../../../tools/push-relay/relay.mjs', './send.ts'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8'));
  assert.equal(/horizonDays: (\d+)/.exec(relay)![1], /HORIZON_S = (\d+) \* DAY_S/.exec(send)![1]);
});

test('a request the relay refuses for now is made again; one it does not understand is not', async () => {
  let left = 2;
  refuse = () => (left-- > 0 ? 429 : undefined);
  await app().created(REF);
  assert.deepEqual(await codes(), ['now 1', 'now 1', 'now 1']);
  calls.length = 0;
  refuse = () => 503;
  await app().created(REF);
  assert.equal(calls.length, 4);
  calls.length = 0;
  refuse = () => 400;
  await app().created(REF);
  assert.equal(calls.length, 1);
});

test('an announcement that failed is made at the next act on the vote, and the reminders stand meanwhile', async () => {
  const rules = app();
  await rules.write(planWrite(plan(NOW + 48 * HOUR)));
  refuse = (call) => (call.method === 'POST' && call.body.at === undefined ? 503 : undefined);
  await rules.write(move('vote'));
  assert.deepEqual((await codes()).slice(0, 2), ['later 4', 'later 5']);
  calls.length = 0;
  refuse = () => undefined;
  await rules.write(planWrite(plan(NOW + 48 * HOUR, { ballotAt: iso(NOW + 5) })));
  assert.deepEqual(await codes(), ['later 4', 'later 5', 'now 3']);
  calls.length = 0;
  await rules.write(planWrite(plan(NOW + 48 * HOUR, { ballotAt: iso(NOW + 6) })));
  assert.equal(calls.length, 0);
});

test('reminders that could not be set are set at the next act, without a second announcement', async () => {
  const rules = app();
  await rules.write(planWrite(plan(NOW + 48 * HOUR)));
  refuse = (call) => (call.body.at !== undefined ? 503 : undefined);
  await rules.write(move('vote'));
  calls.length = 0;
  refuse = () => undefined;
  await rules.write(planWrite(plan(NOW + 48 * HOUR, { ballotAt: iso(NOW + 5) })));
  assert.deepEqual(await codes(), ['later 4', 'later 5']);
});

test('moving to the mandate takes both reminders back, and an opening still waiting', async () => {
  await app().write(move('mandate'));
  assert.deepEqual(
    calls.map((c) => [c.method, c.path, c.body.slot]).sort(),
    [['DELETE', '/v1/slot', await slotFor(keys, ISSUE, 3)], ['DELETE', '/v1/slot', await slotFor(keys, ISSUE, 4)], ['DELETE', '/v1/slot', await slotFor(keys, ISSUE, 5)]].sort(),
  );
});

test('other moves and other properties say nothing', async () => {
  const rules = app();
  await rules.write(move('proposals'));
  await rules.write(act('set_property', { key: 'stage_log', value: '[]' }));
  assert.equal(calls.length, 0);
});

test('a relay that fails does not fail the act', async () => {
  relayDoes = 'throw';
  await app().write(move('mandate'));
  await app().created(REF);
});

// ─── The front ──────────────────────────────────────────────────────────────

const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

test('backing, approving and every vote are not methods that send', async () => {
  const silent = ['upvote', 'downvote', 'remove_vote', 'approve', 'withdraw_approval', 'allocate', 'cast', 'undo',
    'open_ballots', 'add_voters', 'open_poll', 'stake', 'add_comment'];
  for (const method of silent) {
    assert.ok(!front.SENDING_METHODS.includes(method), method);
    front.afterIssueWrite(act(method, { stage: 'vote' }));
  }
  await settle();
  assert.equal(calls.length, 0);
});

test('the front sends through the app, and returns before a relay that hangs', async () => {
  relayDoes = 'hang';
  const before = Date.now();
  assert.equal(front.afterIssueWrite(act('add_proposal', { text: 'x' })), undefined);
  front.afterIssueCreated(REF);
  assert.ok(Date.now() - before < 20);
  await settle();
  // The raised issue waits its turn behind the hanging send of the same issue.
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.except, 'R'.repeat(22));
});

test('nothing for a pilot round’s pages, an issue the community does not list, or no community', async () => {
  const other = { ...act('add_proposal', { text: 'x' }), issueId: `0x${'3'.repeat(64)}` };
  Object.assign(globalThis, { location: { pathname: '/gloki-engage/round/a/b/c/d' } });
  front.afterIssueWrite(other);
  await settle();
  Object.assign(globalThis, { location: { pathname: '/initiative/a/b/c/d' } });
  front.afterIssueWrite({ ...other, communityId: undefined });
  pass = 'none';
  front.afterIssueWrite(other);
  await settle();
  assert.equal(calls.length, 0);
});

test('a planned date that nothing enforces is never announced as a closing time', async () => {
  const rules = app();
  const loose = plan(NOW + 48 * HOUR, { rules: { needsBacker: true, close: 'advisory', resultsAfterVoting: true } });
  await rules.write(planWrite(loose));
  await rules.write(move('vote'));
  assert.deepEqual(await codes(), ['now 3']);
});

test('a secret vote whose closing time cannot be read cancels the reminders set before it', async () => {
  await app({ pollClose: async () => null }).write(linkWrite);
  assert.deepEqual(await codes(), ['cancel', 'cancel', 'cancel', 'later 3', 'now 3']);
});
