// What a feed card says, from what it read (W1-H).
//   node --test src/components/initiative/IssueCard.facts.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterVoteMsg, countIn, stepNumber, stepOf, votesInSecret } from './IssueCard.facts.ts';
import { makeVotePlan, parseVotePlan, votePlanValue } from '../../services/pathway/plan.ts';
import { voteRules } from '../../services/pathway/decisions.ts';

const ME = '0xAbC0000000000000000000000000000000000001';
const OTHER = '0x0000000000000000000000000000000000000002';

test('steps: a list stage becomes a step, five in all', () => {
  assert.equal(stepOf('discussion'), 'discussion');
  assert.equal(stepOf('_unknown'), null);
  assert.equal(stepOf(undefined), null);
  assert.equal(stepNumber('problem'), 1);
  assert.equal(stepNumber('discussion'), 2);
  assert.equal(stepNumber('mandate'), 5);
});

test('causes: roots only, deleted ones left out', () => {
  const comments = {
    1: { id: '1', parentId: '', text: 'a' },
    2: { id: '2', parentId: '1', text: 'reply' },
    3: { id: '3', parentId: '', deleted: true },
    4: { id: '4', text: 'b' },
  };
  assert.deepEqual(countIn('discussion', comments, ME), { n: 2, mine: null });
});

test('causes: the demo answers an array', () => {
  assert.deepEqual(countIn('discussion', [{ id: 'a', parentId: null }, { id: 'b', parentId: 'a' }, null, 'junk'], ME), { n: 1, mine: null });
  assert.deepEqual(countIn('discussion', [], ME), { n: 0, mine: null });
});

test('causes: pledges, their updates and replies to them are not counted', () => {
  const causes = [{ id: '1', parentId: '', category: '' }, { id: '2', parentId: '1' }, { id: '3', parentId: '', category: 'impact' }];
  const mixed = [
    ...causes,
    { id: '4', parentId: '', category: 'pledge' },
    { id: '5', parentId: '4', category: 'pledge-update' },
    { id: '6', parentId: '4', category: 'pledge-change' },
    { id: '7', parentId: '4', category: '' },
  ];
  const byId = (list: { id: string }[]) => Object.fromEntries(list.map((c) => [c.id, c]));
  assert.deepEqual(countIn('discussion', byId(mixed), ME), countIn('discussion', byId(causes), ME));
  assert.deepEqual(countIn('discussion', mixed, ME), { n: 2, mine: null });
});

test('solutions, backers, and answers in another shape', () => {
  assert.deepEqual(countIn('proposals', { 1: { text: 'x' }, 2: { text: 'y' } }, ME), { n: 2, mine: null });
  assert.deepEqual(countIn('mandate', { total: 3, count: 3 }, ME), { n: 3, mine: null });
  assert.equal(countIn('mandate', { total: 3 }, ME), null);
  assert.equal(countIn('discussion', null, ME), null);
  assert.equal(countIn('proposals', [], ME), null);
});

test('open vote: voters, and whether the reader is one, whatever the letter case', () => {
  assert.deepEqual(countIn('vote', { [ME.toLowerCase()]: { 1: 4 }, [OTHER]: {} }, ME), { n: 2, mine: true });
  assert.deepEqual(countIn('vote', { [OTHER]: {} }, ME), { n: 1, mine: false });
  assert.deepEqual(countIn('vote', {}, ''), { n: 0, mine: false });
});

test('secret: the ballot link, or a plan that names secret, leniently', () => {
  assert.equal(votesInSecret('open', {}), false);
  assert.equal(votesInSecret('unusable', {}), true);
  assert.equal(votesInSecret({ poll: 1 }, {}), true);
  assert.equal(votesInSecret('open', { vote_plan: '{"mode":"secret","v":9}' }), true);
  assert.equal(votesInSecret('open', { vote_plan: '{"mode":"open"}' }), false);
  assert.equal(votesInSecret('open', { vote_plan: 'not json' }), false);
});

test('after the vote: results so far while open under A, else "You voted."', () => {
  const start = Date.parse('2027-01-05T09:00:00Z');
  const made = makeVotePlan({
    mode: 'open',
    rules: voteRules('A'),
    closesAt: '2027-01-10T09:00:00Z',
    setAt: '2027-01-05T09:00:00Z',
    setBy: ME,
    ballot: { ballot: ['1'], leftOff: [] },
  });
  assert.ok(made.ok);
  if (!made.ok) return;
  const plan = parseVotePlan(votePlanValue(made.plan));
  assert.equal(afterVoteMsg(plan, start).key, 'pathway.box.voteYouVotedResults');
  assert.equal(afterVoteMsg(plan, Date.parse('2027-01-11T09:00:00Z')).key, 'pathway.box.voteYouVoted');
  // No plan (a vote started before the release): today's rules.
  assert.equal(afterVoteMsg({ kind: 'none' }, start).key, 'pathway.box.voteYouVoted');
  assert.equal(afterVoteMsg({ kind: 'unreadable' }, start).key, 'pathway.box.voteYouVoted');
});
