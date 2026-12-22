// Whether a community has a secret vote running (services/openSecretVotes.ts),
// asked before a member replaces their ballot paper.
//   npm run test:pilot
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStubbed } from './stubbed.testSupport.ts';

const NOW = Date.now() / 1000;
const contract = (n: number) => `0x${String(n).repeat(64)}`;
const link = (n: number) => ({ contract: contract(n), server: 'https://node.test', agent: `0x${'b'.repeat(40)}` });
const issue = (n: number) => JSON.stringify({ ...link(n), poll: 1 });
const round = (n: number) => JSON.stringify({ ...link(n), v: 1, deciding: 1, comparison: 2 });

/** Each issue's properties; null for one whose node does not answer. */
let issues: Record<string, Record<string, string> | null> = {};
/** When each ballot closes, in seconds. */
const closes: Record<string, number> = { [contract(1)]: NOW + 600, [contract(2)]: NOW - 600 };

const { secretVoteOpenIn } = await loadStubbed<{ secretVoteOpenIn: (community: string) => Promise<boolean> }>('../../openSecretVotes.ts', import.meta.url, {
  '/glokiEngageCommunity': { getInitiativeRefs: async () => Object.keys(issues).map((id) => ({ address: 'https://node.test', agent: 'x', contract: id })) },
  '/glokiEngageInitiative': { registerInitiativeHost: () => {} },
  '/contractHosts': {
    hostedContract: (id: string) => ({ read: async () => { if (!issues[id]) throw new Error('away'); return issues[id]; } }),
  },
  '/secretBallot': {
    SECRET_BALLOT_PROPERTY: 'secret_ballot', secretVoteAvailable: () => true,
    issueBallotLink: (_id: string, value?: string) => (value ? JSON.parse(value) : 'open'),
    readSecretBallot: async (l: { contract: string }) => ({ poll: closes[l.contract] ? { closesAt: closes[l.contract] } : null }),
  },
});

test('an open vote of an issue or of a round counts, a closed one and an open ballot do not', async () => {
  const cases: [string, typeof issues, boolean][] = [
    ['no issues', {}, false],
    ['no secret vote', { a: {} }, false],
    ['an issue votes now', { a: {}, b: { secret_ballot: issue(1) } }, true],
    ['a round votes now', { a: { pilot_ballot: round(1) } }, true],
    ['both have closed', { a: { secret_ballot: issue(2) }, b: { pilot_ballot: round(2) } }, false],
    ['a ballot this app cannot read', { a: { secret_ballot: issue(3) } }, false],
  ];
  for (const [what, given, open] of cases) {
    issues = given;
    assert.equal(await secretVoteOpenIn('community'), open, what);
  }
});

test('an issue whose node is away hides no other, and does not block for good', async (t) => {
  t.mock.method(console, 'warn', () => {});
  issues = { gone: null, b: { secret_ballot: issue(1) } };
  assert.equal(await secretVoteOpenIn('community'), true);
  issues = { gone: null };
  assert.equal(await secretVoteOpenIn('community'), false);
});
