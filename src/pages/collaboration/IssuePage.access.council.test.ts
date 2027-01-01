// Who may read an issue: "could not find out" and "not a member" are different answers, and the
// community's pass goes to no node on a guess. The app's own modules, over a stand-in for the node.
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../../services/pilot/real/stubbed.testSupport.ts';
import { coded } from '../../services/errorText.ts';

(globalThis as { localStorage?: Storage }).localStorage = memoryStorage();

const PASS = `0x${'11'.repeat(32)}`;
const ISSUE = `0x${'b'.repeat(64)}`;
const AUTHOR = `0x${'c'.repeat(40)}`;
const ME = `0x${'d'.repeat(40)}`;
const LINK = { server: 'https://author.test', agent: AUTHOR };

type Answer = () => unknown;
const listedHere: Answer = () => [{ node: LINK.server, agent: AUTHOR, contract_id: ISSUE }];
const refused: Answer = () => { throw coded('This community is for its members only', 'refused'); };
const away: Answer = () => { throw coded('Failed to fetch', 'unreachable'); };
const errorPage: Answer = () => { throw new SyntaxError('Unexpected token \'<\', "<html>" is not valid JSON'); };

let community = '';
let n = 0;
let answers: { access: Answer; list: Answer; mine: Answer; closedIssue: Answer; details: Answer; invitations: Answer };
let passesSent: string[];

beforeEach(() => {
  // A new community each time: what the app learned of one is kept while it is open.
  community = `0x${String(++n).padStart(64, 'a')}`;
  passesSent = [];
  answers = {
    access: () => [true, PASS],
    list: listedHere,
    mine: () => [{ id: community, role: 'partner' }],
    closedIssue: () => true,
    details: () => ({ name: 'Footbridge', description: '' }),
    invitations: () => `0x${'e'.repeat(64)}`,
  };
});

const read = async (contract: string, method: string, values: { pass?: string } = {}): Promise<unknown> => {
  if (contract === community) return method === 'get_access' ? answers.access() : answers.list();
  if (values.pass === PASS) passesSent.push(method);
  if (method === 'is_members_only') return answers.closedIssue();
  return null;
};
// The public copy of a community the person has not joined, at the node the link names.
const publicReads: { host: string; contract: string; method: string; values: Record<string, unknown> }[] = [];
const publicRead = async (host: { server: string }, contract: string, method: string, values: Record<string, unknown> = {}): Promise<unknown> => {
  publicReads.push({ host: host.server, contract, method, values });
  if (contract !== community) throw new Error('not expected here');
  return method === 'get_details' ? answers.details() : answers.invitations();
};
const never = () => { throw new Error('not expected here'); };
const { issueAccess } = await loadStubbed<typeof import('./IssuePage.access.ts')>('./IssuePage.access.ts', import.meta.url, {
  '/ibc': {
    read, publicRead, write: never, deploy: never, join: never, leave: never, currentAgent: () => ME, writesSeen: () => 0,
    myContracts: async () => answers.mine(),
  },
  '/contractSources': { DIGITAL_AGENT: {}, COMMUNITY: {}, COMMUNITY_BEFORE: {}, INITIATIVE: {} },
  '/onWrite': { afterIssueWrite: never },
  '/secretBallot': {
    SECRET_BALLOT_PROPERTY: 's', SECRET_VOTE_NOT_COUNTED: 'x', issueBallotLink: never, issuePoll: never, myBallot: never, myChoices: never,
    rememberIssueBallot: never, readSecretBallot: never, resultsAreOut: never, secretVoteAvailable: () => false, wentUncounted: never,
  },
  '/mockApi': {
    ensureDefaultDemoCommunity: never, mockContractRead: never, mockContractWrite: never, mockDeployAny: never,
    mockJoinContract: never, mergeDemoContracts: never,
  },
});
const ask = async (link: typeof LINK | null = LINK) => (await issueAccess(ME, community, ISSUE, link)).kind;

test('a member whose node answers reads the issue', async () => {
  assert.equal(await ask(), 'open');
});

test('a member whose own node answers with an error page is not told they are no member', async () => {
  answers.access = errorPage;
  assert.equal(await ask(), 'unreachable');
  answers.access = () => [true, PASS];
  assert.equal(await ask(), 'open', 'trying again asks again');
});

test('a member who has just joined, and whose copy is still catching up, is not told so either', async () => {
  answers.access = refused;
  assert.equal(await ask(), 'unreachable');
});

test('a refused read whose node cannot say what it holds is not an answer', async () => {
  answers.access = refused;
  answers.mine = away;
  assert.equal(await ask(), 'unreachable');
});

test('a person who does not hold the community, or holds it as a guest, sees "Members only"', async () => {
  answers.access = () => { throw coded('no such contract', 'not-found'); };
  answers.mine = () => [];
  assert.equal(await ask(), 'membersOnly');
  answers.access = refused;
  answers.mine = () => [{ id: community, role: 'guest' }];
  assert.equal(await ask(), 'membersOnly');
});

test('when the list of issues does not arrive, nobody knows', async () => {
  answers.list = away;
  assert.equal(await ask(), 'unreachable');
  assert.equal(await ask(null), 'unreachable');
});

test('an issue the community does not list yet is not "Page not found", and gets no pass', async () => {
  answers.list = () => [];
  assert.equal(await ask(), 'unreachable');
  answers.closedIssue = () => { throw coded('no public contract', 'refused'); };
  assert.equal(await ask(), 'missing', 'the node has no such issue');
  answers.closedIssue = () => false;
  assert.equal(await ask(), 'open', 'an issue anyone may read');
  assert.deepEqual(passesSent, []);
});

test('a reader of an open community\'s issue who has not joined it learns how to join it, at the issue\'s node', async () => {
  answers.access = () => { throw coded('no such contract', 'not-found'); };
  answers.mine = () => [];
  answers.closedIssue = () => false;
  publicReads.length = 0;
  const access = await issueAccess(ME, community, ISSUE, LINK);
  assert.equal(access.kind, 'open');
  assert.ok(access.kind === 'open');
  assert.equal(access.holdsCommunity, false);
  assert.equal(access.communityName, 'Footbridge');
  assert.deepEqual(access.visitor, { name: 'Footbridge', description: '', edition: 2 });
  assert.ok(publicReads.every((r) => r.host === LINK.server && !('pass' in r.values)), 'public reads only, no pass');
  assert.deepEqual(passesSent, []);
});

test('a community from before invitations is joined with its own source', async () => {
  answers.access = () => { throw coded('no such contract', 'not-found'); };
  answers.mine = () => [];
  answers.closedIssue = () => false;
  answers.invitations = () => { throw new Error('unknown method "invitation_message"'); };
  const access = await issueAccess(ME, community, ISSUE, LINK);
  assert.ok(access.kind === 'open' && access.visitor?.edition === 1);
});

test('when the community\'s public copy does not answer, the issue still opens, with no way to join named', async () => {
  answers.access = () => { throw coded('no such contract', 'not-found'); };
  answers.mine = () => [];
  answers.closedIssue = () => false;
  answers.details = away;
  const access = await issueAccess(ME, community, ISSUE, LINK);
  assert.ok(access.kind === 'open' && access.visitor === undefined && access.communityName === undefined);
});
