// Two communities can list one issue at different nodes: each page goes by its own community's list,
// and a list read in the background never moves the issue under an open page.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed, memoryStorage } from '../pilot/real/stubbed.testSupport.ts';

globalThis.localStorage = memoryStorage();
const ISSUE = '0x155e';
const HARBOUR = '0xAA';
const VALLEY = '0xBB';
const lists: Record<string, { address: string; agent: string; contract: string; at?: number }[]> = {
  [HARBOUR]: [{ address: 'https://sam.test', agent: '0xSam', contract: ISSUE, at: 100 }],
  [VALLEY]: [{ address: 'https://eve.test', agent: '0xEve', contract: ISSUE, at: 200 }],
};
let reader = '0xme';
const asked: string[] = [];
const hosted = new Map<string, { read(method: { name: string }): Promise<unknown> }>();
const nothing = () => {};

interface Hosts {
  registerInitiativeHost(issue: string, address: string, agent: string, community?: string): void;
  registerListedInitiatives(community: string, refs: (typeof lists)[string]): void;
  releaseInitiativeHost(issue: string, community: string): void;
  isHostedFrom(community: string, issue: string): boolean;
  hostFromCommunity(community: string, issue: string): boolean;
}
const hosts = await loadStubbed<Hosts>('./glokiEngageInitiative.ts', import.meta.url, {
  '/glokiEngageCommunity': {
    NO_PASS: 'none', addInitiative: nothing, communityAccess: nothing, expectIssue: nothing, getInitiativeRefs: nothing,
    issuePass: async (community: string) => `pass of ${community}`,
    listedHost: (community: string, issue: string) => {
      const ref = Object.entries(lists).find(([id]) => id.toLowerCase() === community.toLowerCase())?.[1].find((r) => r.contract === issue);
      return ref ? { server: ref.address, agent: ref.agent } : null;
    },
  },
  '/contractHosts': { registerHostedContract: (id: string, contract: never) => void hosted.set(id, contract) },
  '/contractSources': { INITIATIVE: {} },
  '/ibc': {
    currentAgent: () => reader, deploy: nothing, write: nothing, writesSeen: () => 0,
    read: async (_id: string, _method: string, values: { pass?: string }, where: { host: { server: string } }) => {
      asked.push(`${where.host.server} ${values.pass}`);
      throw new Error('away');
    },
  },
  '/push/onWrite': { afterIssueWrite: nothing },
  '/secretBallot': {
    SECRET_BALLOT_PROPERTY: 'secret_ballot', SECRET_VOTE_NOT_COUNTED: '', issueBallotLink: nothing, issuePoll: nothing, myBallot: nothing, myChoices: nothing,
    rememberIssueBallot: nothing, readSecretBallot: nothing, resultsAreOut: nothing, secretVoteAvailable: () => false, wentUncounted: nothing,
  },
});

/** The node a read of the issue goes to, and the pass it takes along. */
async function goesTo(): Promise<string> {
  asked.length = 0;
  await hosted.get(ISSUE)!.read({ name: 'get_details' }).catch(nothing);
  return asked[0];
}
const openIn = (community: string) => hosts.registerInitiativeHost(ISSUE, lists[community][0].address, lists[community][0].agent, community);
const readList = (community: string) => hosts.registerListedInitiatives(community, lists[community]);
const SAM = `https://sam.test pass of ${HARBOUR}`;
const EVE = `https://eve.test pass of ${VALLEY}`;

test('an issue page keeps to its own community, whatever list is read after it', async () => {
  openIn(HARBOUR);
  readList(VALLEY);
  assert.equal(await goesTo(), SAM);
  openIn(VALLEY);
  readList(HARBOUR);
  assert.equal(await goesTo(), EVE);
});

test('a result page, whose address names no node, takes its own community\'s', async () => {
  openIn(VALLEY);
  assert.equal(hosts.isHostedFrom(HARBOUR, ISSUE), false);
  assert.equal(hosts.hostFromCommunity(HARBOUR, ISSUE), true);
  assert.equal(hosts.isHostedFrom(HARBOUR, ISSUE), true);
  // A community that does not list the issue changes nothing.
  assert.equal(hosts.hostFromCommunity('0xCC', ISSUE), false);
  assert.equal(await goesTo(), SAM);
});

test('a node only a link named gives way to a list', async () => {
  hosts.registerInitiativeHost(ISSUE, 'https://link.test', '0xEve', '0xCC');
  readList(HARBOUR);
  assert.equal(await goesTo(), SAM);
});

test('a community moves its own listing, and another reader starts afresh', async () => {
  openIn(HARBOUR);
  hosts.registerListedInitiatives(HARBOUR, [{ ...lists[HARBOUR][0], address: 'https://sam2.test' }]);
  assert.equal(await goesTo(), `https://sam2.test pass of ${HARBOUR}`);
  openIn(HARBOUR);
  reader = '0xother';
  readList(VALLEY);
  assert.equal(await goesTo(), EVE);
});

test('with no page on it, the community that listed the issue first says where it is, whichever list is read first', async () => {
  reader = '0xthird';
  readList(VALLEY);
  readList(HARBOUR);
  readList(VALLEY);
  assert.match(await goesTo(), /^https:\/\/sam\.test /);
});

test('a page of the later listing holds the issue only while it is open', async () => {
  openIn(VALLEY);
  readList(HARBOUR);
  readList(VALLEY);
  readList(HARBOUR);
  hosts.releaseInitiativeHost(ISSUE, HARBOUR);
  assert.equal(await goesTo(), EVE);
  hosts.releaseInitiativeHost(ISSUE, VALLEY);
  assert.match(await goesTo(), /^https:\/\/sam\.test /);
});
