// Starting an issue when an answer is lost on the way (create-1, seam-2): never a second issue.
// The app's own code, with the node (services/ibc.ts) replaced.
//   node --test src/services/contracts/startedIssue.council.test.ts
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';

const ME = `0x${'a'.repeat(40)}`;
const PASS = `0x${'7'.repeat(64)}`;
const lostAnswer = () => new Error('no result for request 0xabc');
const revert = (words: string) => Object.assign(new Error(words), { code: 'refused' });
globalThis.sessionStorage = memoryStorage();
globalThis.localStorage = memoryStorage();
console.error = () => {};
// The looks after a lost answer wait seconds; not here.
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = ((run: () => void, ms?: number) => realTimeout(run, (ms ?? 0) >= 15_000 ? ms : 0)) as typeof setTimeout;

type Row = Record<string, unknown>;
const node = {
  membersOnly: false,
  accessAnswers: true,
  listAnswers: true,
  deployed: [] as Row[],
  setUp: new Map<string, unknown>(),
  listed: [] as string[],
  calls: [] as string[],
  /** What happens at the next writes of a method: 'lost' it lands, its answer does not come; 'gone' neither; else a refusal. */
  faults: {} as Record<string, (string | Error)[]>,
};

async function write(contract: string, method: string, values: Row): Promise<null> {
  node.calls.push(method);
  const fault = node.faults[method]?.shift();
  if (fault instanceof Error) throw fault;
  if (fault !== 'gone') {
    if (method === 'set_up' && node.setUp.has(contract)) throw revert('This initiative is already set up');
    if (method === 'set_up' || method === 'set_details') node.setUp.set(contract, values.description);
    if (method === 'add_initiative') node.listed.push(values.contract_id as string);
  }
  if (fault) throw lostAnswer();
  return null;
}

const nothing = () => { throw new Error('not part of this test'); };
const words = (description: string) => ({ description, explanation: 'x', links: [], countries: [] });
let community = 0;

const { createInitiativeOnChain, IssueNotStarted, IssueStartedBefore } = await loadStubbed<typeof import('./glokiEngageInitiative')>(
  './glokiEngageInitiative.ts', import.meta.url, {
    '/ibc': {
      currentAgent: () => ME, writesSeen: () => 0, write,
      deploy: async (request: { args: Row }) => {
        node.calls.push('deploy');
        const fault = node.faults.deploy?.shift();
        if (fault) throw fault;
        node.deployed.push(request.args);
        return `0xISSUE${node.deployed.length}`;
      },
      read: async (_: string, method: string) => {
        if (method === 'get_access' && node.accessAnswers) return [node.membersOnly, PASS];
        if (method === 'get_initiatives' && node.listAnswers) return node.listed.map((contract_id) => ({ node: 'https://n.test', agent: ME, contract_id }));
        throw new Error('timed out');
      },
      publicRead: nothing, join: nothing, leave: nothing, myContracts: nothing, needsTrust: () => false, holdsContract: nothing,
    },
    '/contractSources': { INITIATIVE: {}, COMMUNITY: {}, COMMUNITY_BEFORE: {}, COMMUNITY_DOOR: {} },
    '/secretBallot': {
      SECRET_BALLOT_PROPERTY: 'secret_ballot', SECRET_VOTE_NOT_COUNTED: '', issueBallotLink: nothing, issuePoll: nothing, myBallot: nothing, myChoices: nothing,
      rememberIssueBallot: nothing, readSecretBallot: nothing, resultsAreOut: nothing, secretVoteAvailable: nothing, wentUncounted: nothing,
    },
    '/push/onWrite': { afterIssueWrite: () => {} },
  },
);

const start = (description = 'Broken well') =>
  createInitiativeOnChain({ serverUrl: 'https://n.test', publicKey: ME, communityId: `0xC${community}`, details: words(description) });
const stateOf = async (run: Promise<unknown>) => {
  try {
    await run;
    return 'posted';
  } catch (err) {
    return err instanceof IssueNotStarted ? err.settled.state : (err as Error).name;
  }
};

beforeEach(() => {
  community += 1;
  Object.assign(node, { membersOnly: false, accessAnswers: true, listAnswers: true, deployed: [], setUp: new Map(), listed: [], calls: [], faults: {} });
});

test('the listing landed and its answer was lost: the issue is posted, once', async () => {
  node.faults.add_initiative = ['lost'];
  assert.equal(await start(), '0xISSUE1');
  assert.deepEqual(node.listed, ['0xISSUE1']);
});

test('nobody knows: the next press looks first, and sends nothing when it is there or cannot be told', async () => {
  node.faults.add_initiative = ['lost'];
  node.listAnswers = false;
  assert.equal(await stateOf(start()), 'unknown');
  assert.equal(await stateOf(start()), 'unknown');
  node.listAnswers = true;
  assert.equal(await start(), '0xISSUE1');
  assert.deepEqual(node.calls, ['deploy', 'add_initiative']);
});

test('the listing did not land: the next press lists the same contract', async () => {
  node.faults.add_initiative = ['gone'];
  assert.equal(await stateOf(start()), 'notSaved');
  assert.equal(await start(), '0xISSUE1');
  assert.equal(node.deployed.length, 1);
  assert.deepEqual(node.listed, ['0xISSUE1']);
});

test('the text changed after a listing that may still land: the same contract gets the new words', async () => {
  node.faults.add_initiative = ['gone'];
  await stateOf(start());
  assert.equal(await start('Broken pump'), '0xISSUE1');
  assert.equal(node.setUp.get('0xISSUE1'), 'Broken pump');
  assert.equal(node.deployed.length, 1);
});

test('the text changed and the first try is posted: it says so and sends nothing; the press after starts another', async () => {
  node.faults.add_initiative = ['lost'];
  node.listAnswers = false;
  await stateOf(start());
  node.listAnswers = true;
  const calls = node.calls.length;
  await assert.rejects(start('Another issue'), (err: Error) => err instanceof IssueStartedBefore && err.issueId === '0xISSUE1');
  assert.equal(node.calls.length, calls);
  assert.equal(await start('Another issue'), '0xISSUE2');
});

test('a listing the person did not approve, then other words: a new contract, never the old words', async () => {
  node.faults.add_initiative = [Object.assign(new Error('closed'), { code: 'dismissed' })];
  assert.equal(await stateOf(start()), 'notSaved');
  assert.equal(await start('Broken pump'), '0xISSUE2');
  assert.deepEqual(node.listed, ['0xISSUE2']);
});

test('members only: set_up is tried again after a lost answer, and the deploy says no words', async () => {
  node.membersOnly = true;
  node.faults.set_up = ['lost'];
  assert.equal(await start(), '0xISSUE1');
  assert.deepEqual(node.deployed, [{ description: '', explanation: '', links: [], countries: [], members_only: true }]);
  assert.deepEqual(node.calls, ['deploy', 'set_up', 'set_up', 'add_initiative']);
});

test('members only: set_up fails three times, and the next press goes on with the same contract', async () => {
  node.membersOnly = true;
  node.faults.set_up = ['gone', 'gone', 'gone'];
  assert.equal(await stateOf(start()), 'notSaved');
  assert.deepEqual(node.listed, []);
  assert.equal(await start(), '0xISSUE1');
  assert.equal(node.setUp.get('0xISSUE1'), 'Broken well');
});

test('a deploy whose answer is lost is not posted', async () => {
  node.faults.deploy = [lostAnswer()];
  assert.equal(await stateOf(start()), 'notSaved');
  assert.deepEqual(node.listed, []);
});

test('a community that does not say whether it is members-only gets no issue, nor the rest of one', async () => {
  node.accessAnswers = false;
  assert.notEqual(await stateOf(start()), 'posted');
  assert.deepEqual(node.calls, []);
});
