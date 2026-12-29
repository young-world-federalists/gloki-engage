// An open ballot is not sent once the vote's kept closing time has passed.
// node --test src/services/contracts/lateBallot.council.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';
import { makeVotePlan, stageLogValue, votePlanValue } from '../pathway/plan.ts';
import { errorCode } from '../errorText.ts';

globalThis.localStorage = memoryStorage();
const nothing = () => { throw new Error('not part of this test'); };
const HOUR = 3600e3;
const iso = (ms: number) => new Date(ms).toISOString();
type Adapter = { write: (m: { name: string; values: unknown }) => Promise<unknown> };
let adapter: Adapter | null = null;
let properties: { key: string; value: string }[] = [];
let left: (() => number) | undefined;
let sent = 0;

const { registerInitiativeHost } = await loadStubbed<{ registerInitiativeHost: (...a: string[]) => void }>('./glokiEngageInitiative.ts', import.meta.url, {
  '/ibc': {
    currentAgent: () => '0xme', deploy: nothing, writesSeen: () => 0,
    read: async (_c: string, method: string) => {
      if (method === 'get_parts') return ['0xs', '0xd'];
      if (method === 'get_overview') return { stage: 'vote', properties };
      return true;
    },
    write: async (_c: string, _m: string, _v: unknown, options: { timeLeft?: () => number }) => { sent += 1; left = options.timeLeft; return ''; },
  },
  '/glokiEngageCommunity': { NO_PASS: '0x0', addInitiative: nothing, communityAccess: nothing, expectIssue: nothing, getInitiativeRefs: nothing, issuePass: async () => '0x0', listedHost: () => null },
  '/contractHosts': { registerHostedContract: (_id: string, a: Adapter) => { adapter = a; } },
  '/demo/demoRegistry': { isDemoContract: () => false },
  '/push/onWrite': { afterIssueWrite: () => {} },
  '/contractSources': { INITIATIVE: {} },
  '/secretBallot': {
    SECRET_BALLOT_PROPERTY: 'secret_ballot', SECRET_VOTE_NOT_COUNTED: 'x', issueBallotLink: () => 'open', issuePoll: nothing, myBallot: nothing, myChoices: nothing,
    rememberIssueBallot: nothing, readSecretBallot: nothing, resultsAreOut: nothing, secretVoteAvailable: () => false, wentUncounted: nothing,
  },
});
registerInitiativeHost('I', 'https://node.test', '0xhost', 'C');

/** An open vote with a kept close at `closesAt` (ms), started two days before it. */
function vote(closesAt: number, close: 'fixed' | 'advisory' = 'fixed'): void {
  const setAt = iso(closesAt - 48 * HOUR);
  const made = makeVotePlan({ mode: 'open', rules: { needsBacker: true, close, resultsAfterVoting: true }, closesAt: iso(closesAt), setAt, setBy: '0xa', ballot: { ballot: ['1'], leftOff: [] } });
  assert.ok(made.ok);
  properties = [{ key: 'vote_plan', value: votePlanValue(made.plan) }, { key: 'stage_log', value: stageLogValue([{ stage: 'vote', at: setAt, by: '0xa' }]) }];
  sent = 0;
  left = undefined;
}
// Reads of one moment share an answer (COMBINED_SHARE_MS): each case waits that out.
const settle = () => new Promise((r) => setTimeout(r, 320));
const ballot = { name: 'allocate', values: { allocations: { 1: 4 } } };

test('after the kept close nothing is sent', async () => {
  vote(Date.now() - 1000);
  await assert.rejects(adapter!.write(ballot), (err) => errorCode(err) === 'too-late');
  assert.equal(sent, 0);
});

test('before it the ballot goes, with only the time that is left', async () => {
  await settle();
  vote(Date.now() + 20_000);
  await adapter!.write(ballot);
  assert.equal(sent, 1);
  assert.ok(left && left() > 15_000 && left() <= 20_000);
});

test('a close that was only planned holds nobody back', async () => {
  await settle();
  vote(Date.now() - 1000, 'advisory');
  await adapter!.write(ballot);
  assert.equal(sent, 1);
  assert.equal(left, undefined);
});
