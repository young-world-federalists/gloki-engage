// The move confirmations (PLAN.md 5.5.2), every row.
//   npm run test:pathway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveEffects, moveRefusal, nextMove, whoseMove, type MoveFacts } from './moveEffects.ts';
import { MOVING, pathwayFormat } from './progressMessages.ts';
import { voteRules } from './decisions.ts';
import { translatePlural, interpolate } from '../../i18n/plural.ts';
import type { MoveEffects, MoveId, Msg, ProgressInput } from '../../types/pathway.ts';

const NOW = '2027-01-05T09:00:00Z';
const SOON = '2027-01-08T15:00:00Z'; // Fri 8 Jan, 18:00 EAT
const GONE = '2027-01-04T15:00:00Z'; // Mon 4 Jan, 18:00 EAT
/** The dates here are of 2027, read in 2027: a date of the current year names no year. */
const AT_2027 = () => Date.parse('2027-06-01T00:00:00Z');
const FMT = pathwayFormat('en', undefined, 'Africa/Nairobi', AT_2027);
const LABELS = { a: 'Clean the well', b: 'Fix the pump', c: 'Plant trees', d: 'Ask the county', e: 'Old idea' };

type Over = Partial<Omit<ProgressInput, 'me' | 'counts' | 'vote'>> & {
  counts?: Partial<ProgressInput['counts']>;
  vote?: Partial<ProgressInput['vote']>;
};

function input(over: Over = {}): ProgressInput {
  const { counts, vote, ...rest } = over;
  return {
    stage: 'problem',
    person: 'author',
    isMover: true,
    movers: 'Amina Wanjiru',
    firstMover: 'Amina',
    plannedUntil: null,
    rules: voteRules('A'),
    voteRule: 'verified',
    secretOffered: true,
    community: 'Kibera Water',
    now: NOW,
    ...rest,
    me: { seconded: 'up', voted: false, vouches: 4, vouchesNeeded: 4 },
    counts: { members: 6, seconds: 3, needed: 3, causes: 4, solutions: 3, onBallot: 2, voters: 2, canVote: 5, roll: 4, ...counts },
    vote: { mode: null, closesAt: null, close: 'none', closed: false, counted: false, outcome: null, lastChange: null, ...vote },
  };
}

const say = (m: Msg): string =>
  m.count === undefined ? interpolate(m.en, m.params) : translatePlural({}, 'en', m.key, m.count, { one: m.en, other: m.en }, m.params);

function effects(move: MoveId, over: Over = {}, facts: MoveFacts = {}) {
  const e: MoveEffects = moveEffects(move, input(over), { labels: LABELS, ...facts }, FMT);
  return { does: e.does.map(say), warnings: e.warnings.map(say), refusal: e.refusal ? say(e.refusal) : null, ballot: e.ballot };
}

test('the move and its button for each step', () => {
  assert.equal(nextMove(input({ stage: 'problem' })), 'toCauses');
  assert.equal(nextMove(input({ stage: 'discussion' })), 'toSolutions');
  assert.equal(nextMove(input({ stage: 'proposals' })), 'startVote');
  assert.equal(nextMove(input({ stage: 'vote', vote: { mode: 'open', close: 'fixed', closesAt: SOON } })), 'endVote');
  assert.equal(nextMove(input({ stage: 'vote', vote: { mode: 'open', close: 'fixed', closesAt: GONE } })), 'publish');
  assert.equal(nextMove(input({ stage: 'vote', vote: { mode: 'open', close: 'advisory', closesAt: GONE } })), 'endVote');
  // A secret vote's result shows by itself once counted: there is nothing to press.
  assert.equal(nextMove(input({ stage: 'vote', vote: { mode: 'secret', close: 'fixed', closesAt: SOON } })), null);
  // A secret vote from before plans: nothing turns its page, so its author publishes it, once it is counted.
  const old = (counted: boolean) => input({ stage: 'vote', vote: { mode: 'secret', close: 'none', closed: true, counted } });
  assert.equal(nextMove(old(true)), 'publish');
  assert.equal(moveRefusal('publish', old(true)), null);
  assert.notEqual(moveRefusal('publish', old(false)), null);
  assert.equal(nextMove(input({ stage: 'mandate' })), null);
  const labels = (['toCauses', 'toSolutions', 'startVote', 'endVote', 'publish'] as const).map((m) => say(MOVING.label(m)));
  assert.deepEqual(labels, ['Move to Causes', 'Move to Solutions', 'Start the vote', 'End the vote and publish', 'Publish the result']);
  assert.equal(say(MOVING.title('Start the vote')), 'Start the vote?');
  assert.equal(say(MOVING.noReturn()), 'It cannot go back a step.');
});

test('To Causes: what it does; refused below the threshold', () => {
  assert.deepEqual(effects('toCauses'), {
    does: ['Seconding closes, and the problem text can no longer be edited. Members name what causes the problem.'],
    warnings: [],
    refusal: null,
    ballot: null,
  });
  const below = effects('toCauses', { counts: { seconds: 1 } });
  assert.equal(below.refusal, '2 more members need to second it.');
  assert.deepEqual(below.does, []);
});

test('To Solutions: no causes yet, or few members took part in Causes', () => {
  const does = ['Members can add solutions and back them. Causes stay open until the vote starts.'];
  assert.deepEqual(effects('toSolutions', { stage: 'discussion' }), { does, warnings: [], refusal: null, ballot: null });
  assert.deepEqual(effects('toSolutions', { stage: 'discussion', counts: { causes: 0 } }).warnings, [
    'No causes yet. Solutions will not answer a cause.',
  ]);
  assert.deepEqual(effects('toSolutions', { stage: 'discussion' }, { causePeople: 2 }).warnings, [
    'So far 2 of the 6 members have added or agreed with a cause.',
  ]);
  assert.deepEqual(effects('toSolutions', { stage: 'discussion' }, { causePeople: 1 }).warnings, [
    'So far 1 of the 6 members has added or agreed with a cause.',
  ]);
  // Half or more: nothing to warn about.
  assert.deepEqual(effects('toSolutions', { stage: 'discussion' }, { causePeople: 3 }).warnings, []);
});

test('Start the vote under A: what goes on the ballot, what is left off and why, who sees the hearts', () => {
  const ballot = { on: ['a', 'b'], off: [{ id: 'c', why: 'noBacker' as const }, { id: 'e', why: 'merged' as const }] };
  const e = effects('startVote', { stage: 'proposals' }, { ballot });
  assert.deepEqual(e.does, [
    '2 solutions go on the ballot: “Clean the well” and “Fix the pump”.',
    'Not on the ballot: “Plant trees” (no backer other than its writer).',
    'Nobody can add or back solutions after this. Causes close.',
    'Anyone who can read this issue will see who gave hearts to what.',
  ]);
  assert.deepEqual(e.warnings, []);
  assert.equal(e.refusal, null);
  assert.deepEqual(e.ballot, ballot);

  const two = effects('startVote', { stage: 'proposals' }, {
    ballot: { on: ['a'], off: [{ id: 'c', why: 'noBacker' }, { id: 'd', why: 'noBacker' }] },
  });
  assert.deepEqual(two.does.slice(0, 2), [
    '1 solution goes on the ballot: “Clean the well”.',
    'Not on the ballot: “Plant trees” and “Ask the county” (no backer other than their writers).',
  ]);
  assert.deepEqual(two.warnings, ['Only one solution is on the ballot. Voters will have nothing to choose between.']);
});

test('Start the vote under B and C: every solution goes on, so nothing is said to be left off', () => {
  for (const letter of ['B', 'C'] as const) {
    const e = effects('startVote', { stage: 'proposals', rules: voteRules(letter) }, {
      ballot: { on: ['a', 'b', 'c'], off: [] },
    });
    assert.equal(e.does[0], '3 solutions go on the ballot: “Clean the well”, “Fix the pump” and “Plant trees”.');
    assert.equal(e.does.length, 3);
  }
});

test('Start the vote, secret: no "who sees the hearts" line; unverified members are told they will not be on the list', () => {
  const open = effects('startVote', { stage: 'proposals' }, { unverified: 2 });
  assert.deepEqual(open.warnings, ['2 of the 6 members are not verified yet. They can vote only if they are verified before voting closes.']);
  assert.deepEqual(open.does, [
    'Nobody can add or back solutions after this. Causes close.',
    'Anyone who can read this issue will see who gave hearts to what.',
  ]);
  const secret = effects('startVote', { stage: 'proposals' }, { unverified: 1, mode: 'secret' });
  assert.deepEqual(secret.warnings, ['1 of the 6 members is not verified yet and will not be on the voter list.']);
  assert.deepEqual(secret.does, ['Nobody can add or back solutions after this. Causes close.']);
  // When members vote, verification is not a warning.
  assert.deepEqual(effects('startVote', { stage: 'proposals', voteRule: 'members' }, { unverified: 2 }).warnings, []);
});

test('Start the vote is refused with nothing on the ballot', () => {
  const none = effects('startVote', { stage: 'proposals', counts: { solutions: 0, onBallot: 0 } });
  assert.equal(none.refusal, 'There are no solutions yet. A vote needs at least one, and none can be added once it starts.');
  assert.deepEqual(none.does, []);
  assert.deepEqual(none.warnings, []);
  const unbacked = effects('startVote', { stage: 'proposals' }, { ballot: { on: [], off: [{ id: 'c', why: 'noBacker' }] } });
  assert.equal(unbacked.refusal, 'No solution can go on the ballot, so the vote cannot start.');
  assert.deepEqual(unbacked.ballot, { on: [], off: [{ id: 'c', why: 'noBacker' }] });
  // Without a ballot read, the box's count decides; under B and C, the solution count.
  assert.equal(effects('startVote', { stage: 'proposals', counts: { onBallot: 0 } }).refusal, 'No solution can go on the ballot, so the vote cannot start.');
  assert.equal(effects('startVote', { stage: 'proposals', rules: voteRules('B'), counts: { onBallot: null, solutions: 1 } }).warnings[0],
    'Only one solution is on the ballot. Voters will have nothing to choose between.');
});

const openVote = (close: 'fixed' | 'advisory' | 'none', closesAt: string | null, counts: Over['counts'] = {}): Over => ({
  stage: 'vote',
  counts,
  vote: { mode: close === 'none' ? null : 'open', close, closesAt },
});

test('End an open vote with a fixed close: refused before it unless everyone voted', () => {
  const early = effects('endVote', openVote('fixed', SOON));
  assert.equal(early.refusal, 'Voting closes Fri 8 Jan, 18:00 EAT. You can end it earlier only when everyone who can vote has voted.');
  assert.deepEqual(early.does, []);
  const allIn = effects('endVote', openVote('fixed', SOON, { voters: 5 }));
  assert.equal(allIn.refusal, null);
  assert.deepEqual(allIn.warnings, []);
  assert.deepEqual(allIn.does, ['Voting ends now. The solution with the most hearts is the result. Nobody can vote after this.']);
});

test('End an open vote with a planned close, or none: who is left out, and the planned date', () => {
  const advisory = effects('endVote', openVote('advisory', SOON));
  assert.equal(advisory.refusal, null);
  assert.deepEqual(advisory.warnings, [
    'Voting was planned to close Fri 8 Jan, 18:00 EAT.',
    'Voted: 2 of the 5 members who can vote. Ending now leaves the others out.',
  ]);
  assert.deepEqual(advisory.does, ['Voting ends now. The solution with the most hearts is the result. Nobody can vote after this.']);
  // After the planned date only the count is said.
  assert.deepEqual(effects('endVote', openVote('advisory', GONE)).warnings, [
    'Voted: 2 of the 5 members who can vote. Ending now leaves the others out.',
  ]);
  assert.deepEqual(effects('endVote', openVote('none', null)).warnings, [
    'Voted: 2 of the 5 members who can vote. Ending now leaves the others out.',
  ]);
  assert.deepEqual(effects('endVote', openVote('none', null, { voters: 5 })).warnings, []);
});

test('End an open vote: a tie and an empty vote say no solution would win', () => {
  const tie = effects('endVote', openVote('none', null, { voters: 5 }), { leaders: ['a', 'b'] });
  assert.deepEqual(tie.warnings, [
    '“Clean the well” and “Fix the pump” are tied. If you end it now, no solution wins. You could wait for more votes.',
  ]);
  assert.deepEqual(tie.does, ['Voting ends now. Nobody can vote after this.']);
  const empty = effects('endVote', openVote('advisory', GONE, { voters: 0 }));
  assert.deepEqual(empty.warnings, ['Nobody has voted. If you end it now, there is no result.']);
  assert.deepEqual(empty.does, ['Voting ends now. Nobody can vote after this.']);
  // One leader is no tie.
  assert.deepEqual(effects('endVote', openVote('none', null, { voters: 5 }), { leaders: ['a'] }).warnings, []);
  // No one who may vote has voted, but someone else's hearts make a leader: there is a result.
  const others = effects('endVote', openVote('none', null, { voters: 0 }), { leaders: ['a'] });
  assert.deepEqual(others.warnings, ['Voted: 0 of the 5 members who can vote. Ending now leaves the others out.']);
  assert.deepEqual(others.does, ['Voting ends now. The solution with the most hearts is the result. Nobody can vote after this.']);
});

test('Publish a secret vote: refused until counted, then published as counted', () => {
  const secret = (over: Partial<ProgressInput['vote']>, counts: Over['counts'] = {}): Over => ({
    stage: 'vote',
    counts,
    vote: { mode: 'secret', close: 'fixed', closesAt: SOON, ...over },
  });
  assert.equal(effects('publish', secret({})).refusal, 'Voting closes Fri 8 Jan, 18:00 EAT. You can publish the result after the votes are counted.');
  assert.equal(effects('publish', secret({ closesAt: GONE })).refusal, 'Voting closed Mon 4 Jan, 18:00 EAT. You can publish the result after the votes are counted.');
  assert.equal(effects('publish', secret({ closesAt: null })).refusal, 'You can publish the result after the votes are counted.');
  // The button names it "Publish"; an "endVote" asked of a secret vote is the same move.
  assert.equal(effects('endVote', secret({})).refusal, effects('publish', secret({})).refusal);
  const counted = effects('publish', secret({ closesAt: GONE, counted: true }));
  assert.deepEqual(counted, { does: ['The result is published as counted.'], warnings: [], refusal: null, ballot: null });
  assert.deepEqual(effects('publish', secret({ closesAt: GONE, counted: true }), { leaders: ['a', 'b'] }).warnings, [
    '“Clean the well” and “Fix the pump” are tied, so no solution wins.',
  ]);
  assert.deepEqual(effects('publish', secret({ closesAt: GONE, counted: true }, { voters: 0 })).warnings, [
    'Nobody voted, so there is no result.',
  ]);
});

test('Publish an open vote after its fixed close: no more votes can come, so no "wait"', () => {
  const after = openVote('fixed', GONE);
  assert.deepEqual(effects('publish', after), { does: ['The result is published as counted.'], warnings: [], refusal: null, ballot: null });
  assert.deepEqual(effects('endVote', after).does, ['The result is published as counted.']);
  assert.deepEqual(effects('publish', after, { leaders: ['a', 'b'] }).warnings, ['“Clean the well” and “Fix the pump” are tied, so no solution wins.']);
});

test('an id with no words is quoted as itself', () => {
  const e = moveEffects('startVote', input({ stage: 'proposals' }), { ballot: { on: ['zz'], off: [] } }, FMT);
  assert.equal(say(e.does[0]), '1 solution goes on the ballot: “zz”.');
});

test('two movers at once: a refused press moved nothing; after a lost answer the record says whose move it was', () => {
  assert.equal(whoseMove('refused', null, '0xAb'), 'other');
  assert.equal(whoseMove('refused', { by: '0xCd' }, '0xAb'), 'other');
  assert.equal(whoseMove('lost', { by: '0xCd' }, '0xAb'), 'other');
  assert.equal(whoseMove('lost', { by: '0xaB' }, '0xAb'), 'mine');
  assert.equal(whoseMove('lost', null, '0xAb'), 'unrecorded');
});
