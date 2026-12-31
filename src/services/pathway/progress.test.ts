// The issue box's content (PLAN.md 5.5.1), every row, for each person.
//   npm run test:pathway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { progress } from './progress.ts';
import { moveEffects, type MoveFacts } from './moveEffects.ts';
import { MOVING, msgText, pathwayFormat } from './progressMessages.ts';
import { voteRules } from './decisions.ts';
import { interpolate, translatePlural } from '../../i18n/plural.ts';
import frBox from '../../i18n/pathway/fr.box.ts';
import swBox from '../../i18n/pathway/sw.box.ts';
import frMoving from '../../i18n/pathway/fr.moving.ts';
import swMoving from '../../i18n/pathway/sw.moving.ts';
import frCouncil from '../../i18n/council/fr-a.ts';
import swCouncil from '../../i18n/council/sw-a.ts';
import frShown from '../../i18n/council/fr-v.ts';
import swShown from '../../i18n/council/sw-v.ts';
import type { Dictionary, Locale } from '../../i18n/types.ts';
import type { MoveId, Msg, Person, ProgressInput, ProgressView, Step } from '../../types/pathway.ts';

// Tue 5 Jan 2027, 12:00 in Nairobi. Dates show in East Africa Time.
const NOW = '2027-01-05T09:00:00Z';
const SOON = '2027-01-08T15:00:00Z'; // Fri 8 Jan, 18:00 EAT
const GONE = '2027-01-04T15:00:00Z'; // Mon 4 Jan, 18:00 EAT
const LATER = '2027-01-11T15:00:00Z'; // Mon 11 Jan, 18:00 EAT
const PLAN_AHEAD = '2027-01-09T12:00:00Z'; // Sat 9 Jan
const PLAN_GONE = '2027-01-03T12:00:00Z'; // Sun 3 Jan
/** The dates here are of 2027, read in 2027: a date of the current year names no year. */
const AT_2027 = () => Date.parse('2027-06-01T00:00:00Z');
const FMT = pathwayFormat('en', undefined, 'Africa/Nairobi', AT_2027);

type Over = Partial<Omit<ProgressInput, 'me' | 'counts' | 'vote'>> & {
  me?: Partial<ProgressInput['me']>;
  counts?: Partial<ProgressInput['counts']>;
  vote?: Partial<ProgressInput['vote']>;
};

function input(over: Over = {}): ProgressInput {
  const { me, counts, vote, ...rest } = over;
  return {
    stage: 'problem',
    person: 'member',
    isMover: false,
    movers: 'Amina Wanjiru',
    firstMover: 'Amina',
    plannedUntil: null,
    rules: voteRules('A'),
    voteRule: 'verified',
    secretOffered: true,
    community: 'Kibera Water',
    now: NOW,
    ...rest,
    me: { seconded: null, voted: false, vouches: 0, vouchesNeeded: 2, ...me },
    counts: {
      members: 6, seconds: 1, needed: 3, causes: 4, solutions: 3, onBallot: 2,
      voters: 2, canVote: 5, roll: 4, ...counts,
    },
    vote: {
      mode: null, closesAt: null, close: 'none', closed: false, counted: false, outcome: null, lastChange: null,
      ...vote,
    },
  };
}

const DICTS: Record<Locale, Dictionary> = {
  en: {},
  fr: { ...frBox, ...frMoving, ...frCouncil, ...frShown },
  sw: { ...swBox, ...swMoving, ...swCouncil, ...swShown },
};

/** A Msg as the app shows it, in `lang`, through the same plural rules. */
function say(m: Msg, lang: Locale = 'en'): string {
  const dict = DICTS[lang];
  return m.count === undefined
    ? interpolate(dict[m.key] ?? m.en, m.params)
    : translatePlural(dict, lang, m.key, m.count, { one: m.en, other: m.en }, m.params);
}

const box = (over: Over = {}, coAuthors: 'A' | 'B' | 'C' = 'A') => progress(input(over), FMT, coAuthors);
const you = (v: ProgressView) => (v.you ? say(v.you) : null);
const status = (v: ProgressView) => v.status.map((m) => say(m)).join(' ');
const verify = (v: ProgressView) => (v.verifyLine ? v.verifyLine.map((m) => say(m)).join(' ') : null);
const parts = (v: ProgressView) =>
  1 + (v.you ? 1 : 0) + (v.action ? 1 : 0) + (v.status.length > 0 || v.verifyLine ? 1 : 0);

// ---------------------------------------------------------------------------
// Problem

test('Problem, below the threshold: second it, the count and who starts Causes', () => {
  const v = box();
  assert.equal(say(v.heading), 'Is this a shared problem?');
  assert.equal(you(v), 'Second it if it affects you too. Others see your name. You can undo it.');
  assert.equal(v.action, 'second');
  assert.equal(status(v), 'Seconded: 1 of 6 members. Needed: 3. Next: Causes. Only Amina Wanjiru can start it.');
  assert.equal(v.remind, false);
  assert.equal(v.verifyLine, null);
  assert.equal(v.authorRow, null);
});

test('Problem, after seconding and after "not for me"', () => {
  assert.equal(you(box({ me: { seconded: 'up' } })), 'You seconded it. You can undo it.');
  assert.equal(you(box({ me: { seconded: 'down' } })), 'You said it is not for you. You can undo it.');
});

test('Problem, threshold met: enough, the mover can start it now, and members may remind them', () => {
  const v = box({ counts: { seconds: 3 } });
  assert.equal(
    status(v),
    'Seconded: 3 of 6 members. That is enough to move on. Next: Causes. Only Amina Wanjiru can start it, and can do so now.',
  );
  assert.equal(v.remind, true);
});

test('Problem, a community of one member counts in the singular', () => {
  assert.equal(status(box({ counts: { members: 1, seconds: 0, needed: 1 } })).split(' Next')[0], 'Seconded: 0 of 1 member. Needed: 1.');
});

test('Problem, the author: the count, then their row with the move and why it waits', () => {
  const v = box({ person: 'author', isMover: true });
  assert.equal(you(v), 'Second it if it affects you too. Others see your name. You can undo it.');
  assert.equal(status(v), 'Seconded: 1 of 6 members. Needed: 3.');
  assert.equal(v.remind, false);
  assert.ok(v.authorRow);
  assert.equal(say(v.authorRow.sentence!), 'Only you can move this issue to the next step.');
  assert.equal(v.authorRow.move, 'toCauses');
  assert.equal(say(v.authorRow.disabledReason!), '2 more members need to second it.');
  assert.deepEqual(v.authorRow.more, ['editProblem', 'addMover', 'tellMembers']);

  assert.equal(say(box({ person: 'author', isMover: true, counts: { seconds: 2 } }).authorRow!.disabledReason!), '1 more member needs to second it.');
  const met = box({ person: 'author', isMover: true, counts: { seconds: 3 } });
  assert.equal(met.authorRow!.disabledReason, null);
  assert.equal(status(met), 'Seconded: 3 of 6 members. That is enough to move on.');
});

test('the author row names the other movers; only the starter may add one, and only under Decision 2 A', () => {
  const withOthers = box({ person: 'author', isMover: true, otherMovers: 'Ben Otieno' });
  assert.equal(say(withOthers.authorRow!.sentence!), 'Only you and Ben Otieno can move this issue to the next step.');
  const coAuthor = box({ person: 'member', isMover: true, otherMovers: 'Amina Wanjiru' });
  assert.deepEqual(coAuthor.authorRow!.more, ['editProblem', 'tellMembers']);
  assert.equal(say(coAuthor.authorRow!.sentence!), 'Only you and Amina Wanjiru can move this issue to the next step.');
  for (const letter of ['B', 'C'] as const) {
    assert.deepEqual(box({ person: 'author', isMover: true }, letter).authorRow!.more, ['editProblem', 'tellMembers']);
  }
});

// ---------------------------------------------------------------------------
// Causes

test('Causes: add or agree, the count, and who starts Solutions', () => {
  const v = box({ stage: 'discussion' });
  assert.equal(say(v.heading), 'What causes this problem?');
  assert.equal(you(v), 'Add a cause, or agree with the causes you think are true.');
  assert.equal(v.action, 'addCause');
  assert.equal(status(v), 'Causes so far: 4. Next: Solutions. Only Amina Wanjiru can start it.');
  assert.equal(v.remind, false);
  assert.equal(status(box({ stage: 'discussion', counts: { causes: 0 } })), 'No causes yet. Next: Solutions. Only Amina Wanjiru can start it.');
  assert.equal(status(box({ stage: 'discussion', counts: { causes: null } })), 'Next: Solutions. Only Amina Wanjiru can start it.');
});

test('Causes with a planned date: ahead, and passed (members may then remind the mover)', () => {
  const ahead = box({ stage: 'discussion', plannedUntil: PLAN_AHEAD });
  assert.equal(status(ahead), 'Causes so far: 4. Next: Solutions, planned for Sat 9 Jan. Only Amina Wanjiru can start it.');
  assert.equal(ahead.remind, false);
  const gone = box({ stage: 'discussion', plannedUntil: PLAN_GONE });
  assert.equal(status(gone), 'Causes so far: 4. Next: Solutions. It was planned for Sun 3 Jan. Only Amina Wanjiru can start it.');
  assert.equal(gone.remind, true);
  // An unreadable date is no plan.
  assert.equal(status(box({ stage: 'discussion', plannedUntil: 'soon' })), 'Causes so far: 4. Next: Solutions. Only Amina Wanjiru can start it.');
});

test('Causes, the author: plan dates without "Only …", and the date tool', () => {
  const none = box({ stage: 'discussion', person: 'author', isMover: true });
  assert.equal(status(none), 'Causes so far: 4.');
  assert.equal(none.authorRow!.move, 'toSolutions');
  assert.equal(none.authorRow!.disabledReason, null);
  assert.deepEqual(none.authorRow!.more, ['planDate', 'addMover', 'tellMembers']);
  assert.equal(status(box({ stage: 'discussion', person: 'author', isMover: true, plannedUntil: PLAN_AHEAD })), 'Causes so far: 4. Planned: Sat 9 Jan.');
  assert.equal(status(box({ stage: 'discussion', person: 'author', isMover: true, plannedUntil: PLAN_GONE })), 'Causes so far: 4. It was planned for Sun 3 Jan.');
});

// ---------------------------------------------------------------------------
// Solutions

test('Solutions under each VOTE_ENDING letter: backing for the ballot only with A', () => {
  const a = box({ stage: 'proposals', rules: voteRules('A') });
  assert.equal(say(a.heading), 'What would solve it?');
  assert.equal(you(a), 'Add a solution, or back the ones you want on the ballot.');
  assert.equal(a.action, 'addSolution');
  assert.equal(
    status(a),
    'Solutions so far: 3. On the ballot: 2. Next: Vote. Only Amina Wanjiru can start it. Then nobody can add or back solutions.',
  );
  for (const letter of ['B', 'C'] as const) {
    const v = box({ stage: 'proposals', rules: voteRules(letter) });
    assert.equal(you(v), 'Add a solution, or back the ones you want.');
    assert.equal(status(v), 'Solutions so far: 3. Next: Vote. Only Amina Wanjiru can start it. Then nobody can add or back solutions.');
  }
});

test('Solutions with a planned date, ahead and passed', () => {
  assert.equal(
    status(box({ stage: 'proposals', plannedUntil: PLAN_AHEAD })),
    'Solutions so far: 3. On the ballot: 2. Next: Vote, planned for Sat 9 Jan. Only Amina Wanjiru can start it. Then nobody can add or back solutions.',
  );
  const gone = box({ stage: 'proposals', plannedUntil: PLAN_GONE });
  assert.equal(
    status(gone),
    'Solutions so far: 3. On the ballot: 2. Next: Vote. It was planned for Sun 3 Jan. Only Amina Wanjiru can start it. Then nobody can add or back solutions.',
  );
  assert.equal(gone.remind, true);
});

test('Solutions, the author: counts and plan; the vote cannot start with nothing to vote on', () => {
  const v = box({ stage: 'proposals', person: 'author', isMover: true, plannedUntil: PLAN_AHEAD });
  assert.equal(status(v), 'Solutions so far: 3. On the ballot: 2. Planned: Sat 9 Jan.');
  assert.equal(v.authorRow!.move, 'startVote');
  assert.equal(v.authorRow!.disabledReason, null);
  assert.deepEqual(v.authorRow!.more, ['planDate', 'addMover', 'tellMembers']);
  const none = box({ stage: 'proposals', person: 'author', isMover: true, counts: { solutions: 0, onBallot: 0 } });
  assert.equal(
    say(none.authorRow!.disabledReason!),
    'There are no solutions yet. A vote needs at least one, and none can be added once it starts.',
  );
  const unbacked = box({ stage: 'proposals', person: 'author', isMover: true, counts: { solutions: 2, onBallot: 0 } });
  assert.equal(say(unbacked.authorRow!.disabledReason!), 'No solution can go on the ballot, so the vote cannot start.');
  // Under B and C every solution is on the ballot.
  const b = box({ stage: 'proposals', person: 'author', isMover: true, rules: voteRules('B'), counts: { solutions: 2, onBallot: null } });
  assert.equal(b.authorRow!.disabledReason, null);
});

test('Solutions, a member who is not verified yet: one line after the status, with the registry number', () => {
  const v = box({ stage: 'proposals', person: 'unverified', me: { vouches: 1, vouchesNeeded: 3 } });
  assert.equal(you(v), 'Add a solution, or back the ones you want on the ballot.');
  assert.equal(v.action, 'addSolution');
  assert.equal(
    verify(v),
    "To vote on this issue you need 3 vouches from verified people. You have 1. A secret vote's voter list is fixed when an author sets the vote up. Nobody can be added later.",
  );
  assert.equal(
    verify(box({ stage: 'proposals', person: 'unverified', secretOffered: false, me: { vouches: 0, vouchesNeeded: 1 } })),
    'To vote on this issue you need 1 vouch from a verified person. You have 0.',
  );
  assert.equal(
    verify(box({ stage: 'proposals', person: 'unverified', secretOffered: false, me: { vouchesNeeded: 0 } })),
    'To vote on this issue you need to be verified.',
  );
  // When members vote, being verified changes nothing.
  assert.equal(box({ stage: 'proposals', person: 'unverified', voteRule: 'members' }).verifyLine, null);
  // Not before Solutions: the vote is still two steps away.
  assert.equal(box({ stage: 'problem', person: 'unverified' }).verifyLine, null);
  assert.equal(box({ stage: 'discussion', person: 'unverified' }).verifyLine, null);
});

// ---------------------------------------------------------------------------
// Vote, not secret

const openVote = (letter: 'A' | 'B' | 'C', closesAt: string | null, over: Over = {}): Over => ({
  stage: 'vote',
  rules: voteRules(letter),
  ...over,
  vote: { mode: 'open', close: voteRules(letter).close, closesAt, ...over.vote },
});

test('Vote, open, under A and B: a fixed closing time, then the result shows by itself', () => {
  for (const letter of ['A', 'B'] as const) {
    const v = box(openVote(letter, SOON));
    assert.equal(say(v.heading), 'Which solutions do you want?');
    assert.equal(you(v), 'Give hearts to the solutions you want. You vote once.');
    assert.equal(v.action, 'toBallot');
    assert.equal(
      status(v),
      'Voted: 2 of the 5 members who can vote. Voting closes Fri 8 Jan, 18:00 EAT. Then the result shows here by itself.',
    );
    assert.equal(v.remind, false);
    // Results after you vote.
    assert.equal(you(box(openVote(letter, SOON, { me: { voted: true } }))), 'You voted. See the results so far.');
  }
});

test('Vote, open, fixed and past: closed, the result shows by itself; nobody is reminded', () => {
  const v = box(openVote('A', GONE));
  assert.equal(you(v), null);
  assert.equal(v.action, null);
  assert.equal(status(v), 'Voted: 2 of the 5 members who can vote. Voting closed Mon 4 Jan, 18:00 EAT. The result shows here by itself.');
  assert.equal(v.remind, false);
  assert.equal(you(box(openVote('A', GONE, { me: { voted: true } }))), 'You voted.');
});

test('Vote, open, fixed: a closing time moved later is said, with who moved it', () => {
  const v = box(openVote('A', LATER, { vote: { lastChange: { at: NOW, by: 'Amina Wanjiru', closesAt: LATER } } }));
  assert.equal(
    status(v),
    'Voted: 2 of the 5 members who can vote. Voting closes Mon 11 Jan, 18:00 EAT. Then the result shows here by itself. Closing time moved to Mon 11 Jan, 18:00 EAT by Amina Wanjiru.',
  );
});

test('Vote, open, under C: a planned close the mover may ignore; results as today', () => {
  const v = box(openVote('C', SOON));
  assert.equal(status(v), 'Voted: 2 of the 5 members who can vote. Planned to close Fri 8 Jan, 18:00 EAT. Only Amina Wanjiru can end the vote, at any time.');
  assert.equal(you(box(openVote('C', SOON, { me: { voted: true } }))), 'You voted.');
  assert.equal(v.remind, false);
  // Past the planned date the vote is still open, and looks ready.
  const late = box(openVote('C', GONE));
  assert.equal(late.action, 'toBallot');
  assert.equal(late.remind, true);
});

test('Vote, open, with no plan (votes started before the change): no closing time was set', () => {
  const v = box({ stage: 'vote', rules: voteRules('C'), vote: { mode: null, close: 'none', closesAt: null } });
  assert.equal(status(v), 'Voted: 2 of the 5 members who can vote. Only Amina Wanjiru can end the vote. No closing time was set.');
  assert.equal(v.action, 'toBallot');
  // Everyone who can vote has voted: it looks ready.
  assert.equal(box({ stage: 'vote', counts: { voters: 5 } }).remind, true);
  // Counts not read yet: no count sentence.
  assert.equal(status(box({ stage: 'vote', counts: { canVote: null } })), 'Only Amina Wanjiru can end the vote. No closing time was set.');
});

test('Vote, open, the author: end early only when everyone voted (fixed), publish after the close', () => {
  const early = box(openVote('A', SOON, { person: 'author', isMover: true }));
  assert.equal(status(early), 'Voted: 2 of the 5 members who can vote. Voting closes Fri 8 Jan, 18:00 EAT.');
  assert.equal(early.authorRow!.move, 'endVote');
  assert.equal(
    say(early.authorRow!.disabledReason!),
    'Voting closes Fri 8 Jan, 18:00 EAT. You can end it earlier only when everyone who can vote has voted.',
  );
  assert.deepEqual(early.authorRow!.more, ['changeClose', 'addMover', 'tellMembers']);

  const allIn = box(openVote('A', SOON, { person: 'author', isMover: true, counts: { voters: 5 } }));
  assert.equal(allIn.authorRow!.move, 'endVote');
  assert.equal(allIn.authorRow!.disabledReason, null);

  const after = box(openVote('B', GONE, { person: 'author', isMover: true }));
  assert.equal(status(after), 'Voted: 2 of the 5 members who can vote. Voting closed Mon 4 Jan, 18:00 EAT.');
  assert.equal(after.authorRow!.move, 'publish');
  assert.equal(after.authorRow!.disabledReason, null);
  assert.deepEqual(after.authorRow!.more, ['addMover', 'tellMembers']);

  const c = box(openVote('C', SOON, { person: 'author', isMover: true }));
  assert.equal(status(c), 'Voted: 2 of the 5 members who can vote. Planned to close Fri 8 Jan, 18:00 EAT.');
  assert.equal(c.authorRow!.move, 'endVote');
  assert.equal(c.authorRow!.disabledReason, null);
  assert.equal(status(box(openVote('C', GONE, { person: 'author', isMover: true }))), 'Voted: 2 of the 5 members who can vote. Voting was planned to close Mon 4 Jan, 18:00 EAT.');
  assert.equal(
    status(box({ stage: 'vote', person: 'author', isMover: true })),
    'Voted: 2 of the 5 members who can vote. No closing time was set.',
  );
});

test('Vote, open, the author: "Only you can move this issue" goes where the vote closes by itself, and stays elsewhere', () => {
  const sentence = (over: Over) => box({ ...over, person: 'author', isMover: true, otherMovers: 'Ben Otieno' }).authorRow!.sentence;
  const byHand = 'Only you and Ben Otieno can move this issue to the next step.';
  assert.equal(sentence(openVote('A', SOON)), null);
  assert.equal(sentence(openVote('A', SOON, { counts: { voters: 5 } })), null);
  assert.equal(sentence(openVote('B', GONE)), null);
  // A close that is only planned, or none: a mover ends the vote.
  assert.equal(say(sentence(openVote('C', SOON))!), byHand);
  assert.equal(say(sentence({ stage: 'vote' })!), byHand);
});

test('Vote, open, a member who is not verified: the box says how to still vote in time', () => {
  const v = box(openVote('A', SOON, { person: 'unverified', me: { vouches: 1, vouchesNeeded: 4 } }));
  assert.equal(you(v), 'Only verified members can vote. You need 4 vouches; you have 1. If you are verified before voting closes, you can still vote.');
  assert.equal(v.action, 'getVerified');
  assert.equal(v.verifyLine, null);
  assert.equal(
    you(box(openVote('A', SOON, { person: 'unverified', me: { vouches: 0, vouchesNeeded: 1 } }))),
    'Only verified members can vote. You need 1 vouch; you have 0. If you are verified before voting closes, you can still vote.',
  );
  assert.equal(
    you(box(openVote('A', SOON, { person: 'unverified', me: { vouchesNeeded: 0 } }))),
    'Only verified members can vote. If you are verified before voting closes, you can still vote.',
  );
  // Too late once voting has closed.
  const closed = box(openVote('A', GONE, { person: 'unverified' }));
  assert.equal(closed.you, null);
  assert.equal(closed.action, null);
  // Members may vote: a member like any other.
  assert.equal(box(openVote('A', SOON, { person: 'unverified', voteRule: 'members' })).action, 'toBallot');
});

// ---------------------------------------------------------------------------
// Vote, secret

const secretVote = (over: Over = {}): Over => ({
  stage: 'vote',
  ...over,
  vote: { mode: 'secret', close: 'fixed', closesAt: SOON, ...over.vote },
});

test('Vote, secret, never set up: nobody is asked to vote, and the authors are sent to the set-up, before the closing time and after', () => {
  const unset = (closesAt: string, isMover = false) => box(secretVote({ isMover, vote: { listMade: false, closesAt } }));
  for (const closesAt of [SOON, GONE]) {
    const v = unset(closesAt);
    assert.deepEqual([v.you, v.action, v.remind], [null, null, false]);
    const mover = unset(closesAt, true);
    assert.equal(mover.authorRow?.sentence?.key, 'council.v.setUpHere');
    assert.equal(mover.authorRow?.move, null);
  }
  assert.deepEqual(unset(SOON).status.map((m) => m.key), ['council.v.setUpWaits']);
  assert.deepEqual(unset(GONE).status.map((m) => m.key), ['council.v.neverSetUp', 'council.v.setUpAgain']);
});

test('Vote, secret, with no plan: its result waits for a mover, and says so', () => {
  const v = box(secretVote({ vote: { close: 'none', closesAt: GONE, closed: true, counted: true } }));
  assert.ok(v.status.some((m) => m.key === 'council.v.publishAfterCount'));
  assert.ok(!v.status.some((m) => m.key === 'council.v.voteFixedPast'));
});

test('Vote, secret: the voter list, the closing time, and a result that shows by itself after the count', () => {
  const v = box(secretVote());
  assert.equal(you(v), 'Give hearts to the solutions you want. You vote once.');
  assert.equal(v.action, 'toBallot');
  assert.equal(
    status(v),
    'Voted: 2 of the 4 people on the voter list. Voting closes Fri 8 Jan, 18:00 EAT. Once the ballots are counted, the result shows here by itself.',
  );
  // "Results after" names when the ballots can be opened (the poll's time), never the close.
  assert.equal(you(box(secretVote({ me: { voted: true }, vote: { resultsAt: LATER } }))), 'You voted. Results after Mon 11 Jan, 18:00 EAT.');
  assert.equal(you(box(secretVote({ me: { voted: true } }))), 'You voted.');
  // A ballot made on this device that is not in yet (not handed in, or waiting for a box that is away): never "You voted".
  const waiting = box(secretVote({ me: { voted: false, ballotWaiting: true } }));
  assert.equal(you(waiting), 'Your ballot is not in yet. See why on the ballot.');
  assert.equal(waiting.action, 'toBallot');
  assert.equal(v.remind, false);

  const closed = box(secretVote({ vote: { closesAt: GONE } }));
  assert.equal(status(closed), 'Voted: 2 of the 4 people on the voter list. Voting closed Mon 4 Jan, 18:00 EAT. Once the ballots are counted, the result shows here by itself.');
  assert.equal(closed.remind, false);
  const counted = box(secretVote({ vote: { closesAt: GONE, counted: true } }));
  assert.equal(status(counted), 'Voted: 2 of the 4 people on the voter list. Voting closed Mon 4 Jan, 18:00 EAT. The result shows here by itself.');
  assert.equal(counted.remind, false);
});

test('Vote, secret, the author: nothing to publish, the result shows by itself', () => {
  const v = box(secretVote({ person: 'author', isMover: true }));
  assert.equal(status(v), 'Voted: 2 of the 4 people on the voter list. Voting closes Fri 8 Jan, 18:00 EAT.');
  assert.equal(v.authorRow!.move, null);
  assert.equal(v.authorRow!.disabledReason, null);
  assert.equal(say(v.authorRow!.sentence!), 'Nothing to press: the result shows by itself when the ballots are counted.');
  assert.deepEqual(v.authorRow!.more, ['addMover', 'tellMembers']);
  for (const vote of [{ closesAt: GONE }, { closesAt: GONE, counted: true }]) {
    assert.equal(box(secretVote({ person: 'author', isMover: true, vote })).authorRow!.move, null);
  }
});

test('Vote, secret: not on the voter list, with "next time" for people who are not verified', () => {
  const v = box(secretVote({ person: 'notOnList', me: { vouches: 4, vouchesNeeded: 4 } }));
  assert.equal(you(v), "You are not on this vote's voter list. It was fixed when the secret vote was set up. You can follow the result.");
  assert.equal(v.action, null);
  assert.equal(
    you(box(secretVote({ person: 'unverified' }))),
    "You are not on this vote's voter list. It was fixed when the secret vote was set up. You can follow the result. Getting verified now lets you vote next time.",
  );
  assert.equal(
    you(box(secretVote({ person: 'notOnList', me: { vouches: 1, vouchesNeeded: 4 } }))),
    "You are not on this vote's voter list. It was fixed when the secret vote was set up. You can follow the result. Getting verified now lets you vote next time.",
  );
  // Before an author's set-up there is no list to be left off.
  const early = secretVote({ person: 'unverified', voteRule: 'verified', me: { vouches: 1, vouchesNeeded: 4 } });
  const before = box({ ...early, vote: { ...early.vote, listMade: false } });
  assert.equal(you(before), 'To vote on this issue you need 4 vouches from verified people. You have 1.');
  assert.equal(before.action, 'getVerified');
  // An open vote has no list: such a member reads what any member reads.
  assert.equal(box(openVote('A', SOON, { person: 'notOnList' })).action, 'toBallot');
});

// ---------------------------------------------------------------------------
// Mandate

test('Mandate with a winner: back it; not binding; the last step', () => {
  const v = box({ stage: 'mandate', vote: { outcome: 'winner' } });
  assert.equal(say(v.heading), 'The voters chose a solution');
  assert.equal(you(v), 'You can say you agree with the result. It does not use your points.');
  assert.equal(v.action, 'backMandate');
  assert.equal(status(v), 'Not binding: it says what the voters want done. This is the last step.');
  assert.equal(v.remind, false);
  const u = box({ stage: 'mandate', person: 'unverified', vote: { outcome: 'winner' }, me: { vouches: 2, vouchesNeeded: 4 } });
  assert.equal(you(u), 'Only verified members can say they agree with the result. You need 4 vouches; you have 2.');
  assert.equal(u.action, 'getVerified');
  assert.equal(you(box({ stage: 'mandate', person: 'unverified', vote: { outcome: 'winner' }, me: { vouchesNeeded: 0 } })), 'Only verified members can say they agree with the result.');
});

test('Mandate, tied and empty: no mandate; the authors may start a new issue from it', () => {
  for (const [outcome, heading] of [['tied', 'The vote was tied. No solution won.'], ['empty', 'Nobody voted. No solution won.']] as const) {
    const member = box({ stage: 'mandate', vote: { outcome } });
    assert.equal(say(member.heading), heading);
    assert.equal(member.you, null);
    assert.equal(member.action, null);
    assert.equal(status(member), 'There is nothing to act on. This is the last step.');
    const author = box({ stage: 'mandate', person: 'author', isMover: true, vote: { outcome } });
    assert.equal(author.action, 'newIssueFrom');
    assert.equal(status(author), 'There is nothing to act on. This is the last step.');
    assert.equal(say(author.authorRow!.sentence!), 'Tell the members the result, so they know.');
    assert.equal(author.authorRow!.move, null);
    assert.equal(author.authorRow!.disabledReason, null);
    // Since 26 Dec 2026 the starter may add someone at the Mandate too, who can then post news on the result.
    assert.deepEqual(author.authorRow!.more, ['addMover', 'tellMembers']);
  }
  const unknown = box({ stage: 'mandate' });
  assert.equal(say(unknown.heading), 'The vote has ended.');
  assert.equal(status(unknown), 'This is the last step.');
});

test('Mandate of a secret vote still being counted: it says so, and nobody is asked to tell a result', () => {
  const counting = { mode: 'secret', counting: true } as const;
  const member = box({ stage: 'mandate', vote: counting });
  assert.equal(say(member.heading), 'The vote has ended.');
  assert.equal(status(member), 'Once the ballots are counted, the result shows here by itself.');
  for (const vote of [counting, { mode: 'secret' }, { mode: 'open' }] as const) {
    const author = box({ stage: 'mandate', person: 'author', isMover: true, vote });
    assert.equal(author.authorRow!.sentence, null);
    assert.deepEqual(author.authorRow!.more, ['addMover']);
  }
  const counted = box({ stage: 'mandate', person: 'author', isMover: true, vote: { mode: 'secret', outcome: 'winner' } });
  assert.equal(say(counted.authorRow!.sentence!), 'Tell the members the result, so they know.');
});

// ---------------------------------------------------------------------------
// People who cannot act

const STEPS: Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];

test('not a member, and an organisation: the "you" sentence and action change, the status stays', () => {
  for (const stage of STEPS) {
    const over: Over = { stage, vote: { outcome: stage === 'mandate' ? 'winner' : null } };
    const member = box(over);
    const outsider = box({ ...over, person: 'nonMember' });
    assert.equal(you(outsider), 'To take part, join Kibera Water.');
    assert.equal(outsider.action, 'join');
    assert.equal(status(outsider), status(member));
    assert.equal(outsider.remind, false);
    const org = box({ ...over, person: 'organisation' });
    assert.equal(you(org), 'Organisations can read, but only people take part. Each person has an equal say.');
    assert.equal(org.action, null);
    assert.equal(status(org), status(member));
    assert.equal(org.remind, false);
  }
});

test('not a member: a community without a name, and a Problem whose members cannot be counted', () => {
  assert.equal(you(box({ person: 'nonMember', community: '' })), 'To take part, join this community.');
  assert.equal(you(box({ person: 'nonMember', community: '  ' })), 'To take part, join this community.');
  // No "0 of 0": the count is left out, the next line stays and does not say it is ready.
  for (const seconds of [0, 1, 4]) {
    const v = box({ person: 'nonMember', counts: { members: 0, seconds, needed: 1 } });
    assert.equal(status(v), 'Next: Causes. Only Amina Wanjiru can start it.');
    assert.doesNotMatch(status(v), /of 0/);
    assert.equal(v.remind, false);
  }
});

// ---------------------------------------------------------------------------
// Every person, every step, every state

const PEOPLE: Person[] = ['author', 'member', 'unverified', 'notOnList', 'nonMember', 'organisation'];

/** Inputs for every row of 5.5.1, for one person. */
function scenarios(person: Person, isMover: boolean): ProgressInput[] {
  const out: ProgressInput[] = [];
  const add = (over: Over) => out.push(input({ ...over, person, isMover }));
  for (const letter of ['A', 'B', 'C'] as const) {
    const rules = voteRules(letter);
    for (const seconded of [null, 'up', 'down'] as const) {
      for (const seconds of [0, 2, 3, 6]) add({ stage: 'problem', rules, counts: { seconds }, me: { seconded } });
    }
    for (const plannedUntil of [null, PLAN_AHEAD, PLAN_GONE]) {
      for (const causes of [null, 0, 4]) add({ stage: 'discussion', rules, plannedUntil, counts: { causes } });
      for (const solutions of [null, 0, 1, 3]) {
        for (const secretOffered of [true, false]) {
          add({ stage: 'proposals', rules, plannedUntil, secretOffered, counts: { solutions, onBallot: solutions === null ? null : Math.min(solutions, 1) } });
        }
      }
    }
    for (const closesAt of [null, SOON, GONE]) {
      for (const voted of [false, true]) {
        for (const voters of [0, 2, 5]) {
          add({ stage: 'vote', rules, me: { voted }, counts: { voters }, vote: { mode: 'open', close: closesAt ? rules.close : 'none', closesAt } });
          add({ stage: 'vote', rules, me: { voted }, counts: { voters }, vote: { mode: null, close: 'none', closesAt: null } });
          add({ stage: 'vote', rules, me: { voted }, counts: { voters }, vote: { mode: 'open', close: 'fixed', closesAt: closesAt ?? SOON, lastChange: { at: NOW, by: 'Amina Wanjiru', closesAt: closesAt ?? SOON } } });
          for (const counted of [false, true]) {
            add({ stage: 'vote', rules, me: { voted }, counts: { voters }, vote: { mode: 'secret', close: 'fixed', closesAt, counted, resultsAt: closesAt ? LATER : null } });
            add({ stage: 'vote', rules, me: { voted }, counts: { voters }, vote: { mode: 'secret', close: 'none', closesAt, counted } });
          }
          add({ stage: 'vote', rules, vote: { mode: 'secret', listMade: false, close: 'fixed', closesAt } });
          if (!voted) add({ stage: 'vote', rules, me: { voted, ballotWaiting: true }, counts: { voters }, vote: { mode: 'secret', close: 'fixed', closesAt, resultsAt: closesAt ? LATER : null } });
        }
      }
    }
    for (const outcome of ['winner', 'tied', 'empty', null] as const) add({ stage: 'mandate', rules, vote: { outcome } });
  }
  // A community whose name or members are not known to this reader.
  for (const stage of STEPS) add({ stage, community: '', counts: { members: 0 } });
  for (const vouchesNeeded of [0, 1, 4]) {
    for (const stage of STEPS) add({ stage, me: { vouches: 0, vouchesNeeded }, vote: { outcome: 'winner', mode: stage === 'vote' ? 'secret' : null, closesAt: SOON } });
    add({ stage: 'vote', me: { vouches: 0, vouchesNeeded }, vote: { mode: 'open', close: 'fixed', closesAt: SOON } });
  }
  return out;
}

const ALL: ProgressInput[] = PEOPLE.flatMap((person) => [
  ...scenarios(person, false),
  ...(person === 'author' || person === 'member' || person === 'unverified' || person === 'notOnList' ? scenarios(person, true) : []),
]);

test('someone who does not move the issue on never sees more than four parts', () => {
  let checked = 0;
  for (const i of ALL.filter((x) => !x.isMover)) {
    const v = progress(i, FMT);
    assert.ok(parts(v) <= 4, `${i.person} at ${i.stage}: ${parts(v)} parts`);
    assert.equal(v.authorRow, null);
    checked++;
  }
  assert.ok(checked > 500);
});

test('the people who move it on always get their row, and never a remind button', () => {
  for (const i of ALL.filter((x) => x.isMover)) {
    const v = progress(i, FMT);
    assert.ok(v.authorRow, `${i.person} at ${i.stage}`);
    assert.equal(v.remind, false);
    // With no result known at the Mandate there is nothing to tell the members yet.
    assert.equal(v.authorRow.more.includes('tellMembers'), i.stage !== 'mandate' || i.vote.outcome !== null);
    // Only the Result, and a secret vote with a plan (its result shows by itself), have no move.
    assert.equal(v.authorRow.move === null, i.stage === 'mandate' || (i.stage === 'vote' && i.vote.mode === 'secret' && i.vote.close !== 'none'));
  }
});

test('the model reads no clock: the same input gives the same view', () => {
  const realNow = Date.now;
  Date.now = () => {
    throw new Error('Date.now was called');
  };
  try {
    for (const i of ALL) assert.deepEqual(progress(i, FMT), progress(i, FMT));
  } finally {
    Date.now = realNow;
  }
});

// ---------------------------------------------------------------------------
// French and Swahili for every message

const MOVES: MoveId[] = ['toCauses', 'toSolutions', 'startVote', 'endVote', 'publish'];
const FACTS: MoveFacts[] = [
  {},
  { causePeople: 1, unverified: 1, leaders: ['a', 'b'], labels: { a: 'Clean the well', b: 'Fix the pump' } },
  { causePeople: 2, unverified: 3, mode: 'secret', ballot: { on: ['a'], off: [{ id: 'c', why: 'noBacker' }] }, leaders: ['a'] },
  { mode: 'open', ballot: { on: ['a', 'b'], off: [{ id: 'c', why: 'noBacker' }, { id: 'd', why: 'noBacker' }, { id: 'e', why: 'merged' }] } },
  { ballot: { on: [], off: [{ id: 'c', why: 'noBacker' }] } },
];

/** Every Msg the model and the confirmations can give. */
function everyMsg(): Msg[] {
  const out: Msg[] = [];
  for (const i of ALL) {
    const v = progress(i, FMT);
    out.push(v.heading, ...v.status, ...(v.you ? [v.you] : []), ...(v.verifyLine ?? []));
    if (v.authorRow) out.push(...(v.authorRow.sentence ? [v.authorRow.sentence] : []), ...(v.authorRow.disabledReason ? [v.authorRow.disabledReason] : []));
    if (i.isMover) {
      for (const move of MOVES) {
        for (const facts of FACTS) {
          const e = moveEffects(move, i, facts, FMT);
          out.push(...e.does, ...e.warnings, ...(e.refusal ? [e.refusal] : []));
        }
      }
    }
  }
  for (const move of MOVES) out.push(MOVING.label(move), MOVING.title('x'));
  out.push(MOVING.noReturn());
  return out;
}

test('a members vote never asks anyone to get verified', () => {
  for (const stage of ['proposals', 'vote', 'mandate'] as Step[]) {
    for (const mode of stage === 'vote' ? (['open', 'secret'] as const) : (['open'] as const)) {
      const v = box({ stage, voteRule: 'members', person: 'member', vote: { mode, listMade: true, closesAt: SOON, close: 'fixed', outcome: stage === 'mandate' ? 'winner' : null } });
      assert.equal(v.verifyLine, null);
      assert.notEqual(v.action, 'getVerified');
      assert.doesNotMatch([v.you ? say(v.you) : '', status(v)].join(' '), /verif/i);
    }
  }
  const left = box({ stage: 'vote', voteRule: 'members', person: 'notOnList', vote: { mode: 'secret', listMade: true, closesAt: SOON } });
  assert.doesNotMatch(you(left) ?? '', /verified/);
});

test('a members vote: who joined after it started, and a list this device could not read', () => {
  const vote = { mode: 'open' as const, close: 'fixed' as const, closesAt: SOON };
  const late = box({ stage: 'vote', voteRule: 'members', joinedLate: true, vote });
  assert.equal(you(late), 'You joined after this vote started, so you cannot vote in it. You can vote in the next one.');
  assert.equal(late.action, null);
  const secretLate = box({ stage: 'vote', voteRule: 'members', person: 'notOnList', joinedLate: true, vote: { mode: 'secret', listMade: true, closesAt: SOON } });
  assert.equal(you(secretLate), you(late));
  const over = box({ stage: 'vote', voteRule: 'members', joinedLate: true, vote: { ...vote, closesAt: GONE } });
  assert.equal(over.you, null);
  assert.equal(over.action, null);
  const unread = box({ stage: 'vote', voteRule: 'members', votersUnread: true, vote });
  assert.equal(you(unread), 'This device could not read the voter list, so it shows no ballot and no result. Try again.');
  assert.equal(unread.action, null);
});

test('every message has French and Swahili, fills every {token}, and uses no dash', () => {
  const seen = new Map<string, Msg>();
  for (const m of everyMsg()) seen.set(`${m.key} ${m.count ?? ''} ${JSON.stringify(m.params ?? {})}`, m);
  const keys = new Set<string>();
  for (const m of seen.values()) {
    keys.add(m.key);
    for (const lang of ['fr', 'sw'] as const) {
      const forms = m.count === undefined ? [m.key] : [`${m.key}.one`, `${m.key}.other`];
      for (const k of forms) assert.ok(k in DICTS[lang], `${k}: no ${lang}`);
    }
    for (const lang of ['en', 'fr', 'sw'] as const) {
      const text = say(m, lang);
      assert.doesNotMatch(text, /\{\w+\}/, `${m.key} (${lang}): ${text}`);
      assert.doesNotMatch(text, /[\u2013\u2014]/, `${m.key} (${lang}) has a dash`);
      assert.ok(text.trim().length > 0, `${m.key} (${lang}) is empty`);
    }
    assert.doesNotMatch(m.en, /\binitiative\b|\bcast\b|moves it on|\bDAO\b/i, m.key);
  }
  // Every box and moving entry in the dictionaries is reached by some state. The council plan's words
  // (`council.a.*`) took the place of one; its translation stays until the old key is cleared away.
  const replaced = new Set(['pathway.box.mandateHeading']);
  for (const key of Object.keys(DICTS.fr)) {
    const base = key.replace(/\.(one|other)$/, '');
    if (key.startsWith('pathway.box.') && !replaced.has(base)) assert.ok(keys.has(base), `${key} is never shown`);
  }
});

test('a Msg turns into text through t and tn, plural forms included', () => {
  const t = (key: string, en?: string, vars?: Record<string, string | number>) => interpolate(DICTS.fr[key] ?? en ?? key, vars);
  const tn = (key: string, n: number, forms: { one: string; other: string }, vars?: Record<string, string | number>) =>
    translatePlural(DICTS.fr, 'fr', key, n, forms, vars);
  const v = box({ stage: 'vote', counts: { voters: 1, canVote: 1 } });
  assert.equal(msgText(t, tn, v.heading), 'Quelles solutions voulez-vous ?');
  assert.equal(msgText(t, tn, v.status[0]), 'Votants : 1 sur 1 membre qui peut voter.');
  assert.equal(msgText(t, tn, box({ stage: 'vote' }).status[0]), 'Votants : 2 sur les 5 membres qui peuvent voter.');
  assert.equal(say(box({ stage: 'vote' }).status[0], 'sw'), 'Wamepiga kura: 2 kati ya wanachama 5 wanaoweza kupiga kura.');
  // An English reader with no dictionary gets the English chosen for the count.
  const en = (key: string, e?: string, vars?: Record<string, string | number>) => interpolate(e ?? key, vars);
  const enN = (key: string, n: number, forms: { one: string; other: string }, vars?: Record<string, string | number>) =>
    translatePlural({}, 'en', key, n, forms, vars);
  assert.equal(msgText(en, enN, v.status[0]), 'Voted: 1 of the 1 member who can vote.');
});

test('dates name their time zone, in the reader\'s language', () => {
  assert.equal(FMT.time(SOON), 'Fri 8 Jan, 18:00 EAT');
  assert.equal(FMT.day(PLAN_AHEAD), 'Sat 9 Jan');
  const fr = pathwayFormat('fr', (s) => (s === 'discussion' ? 'Causes' : s), 'Africa/Nairobi', AT_2027);
  assert.match(fr.time(SOON), /^ven\. 8 janv\., 18:00 EAT$/);
  assert.equal(fr.quote('Réparer la pompe'), '«\u00a0Réparer la pompe\u00a0»');
  assert.equal(fr.list(['A', 'B', 'C']), 'A, B et C');
  assert.equal(fr.stage('discussion'), 'Causes');
  assert.equal(pathwayFormat('sw', undefined, 'Africa/Nairobi', AT_2027).list(['A', 'B']), 'A na B');
  assert.equal(FMT.time('not a date'), 'not a date');
  assert.equal(pathwayFormat('en', undefined, 'Europe/Paris', AT_2027).time(SOON), 'Fri 8 Jan, 16:00 CET');
});

test('a starter who may not vote can still add someone, at the Vote and at the Mandate (moves-5)', () => {
  for (const stage of ['vote', 'mandate'] as const) {
    for (const person of ['author', 'unverified', 'notOnList', 'organisation'] as const) {
      const v = box({ stage, person, isMover: true, vote: { mode: 'open', closed: stage === 'mandate' } });
      assert.ok(v.authorRow!.more.includes('addMover'), `${stage} ${person}`);
    }
    // Not a co-author who may vote, and nobody who does not move the issue.
    assert.ok(!box({ stage, person: 'member', isMover: true }).authorRow!.more.includes('addMover'));
    assert.equal(box({ stage, person: 'unverified' }).authorRow, null);
  }
});
