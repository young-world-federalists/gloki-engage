// The box and the moves of a short issue: every row of its two tables, for each person.
//   npm run test:pathway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leftStepView, progress } from './progress.ts';
import { moveEffects, moveRefusal, nextMove, nextShown, type MoveFacts } from './moveEffects.ts';
import { BOX, MOVING, SHORT, eitherOf, pathwayFormat, plannedDays, shortFormat } from './progressMessages.ts';
import { shortSecondsNeeded, type Timetable } from './shortPath.ts';
import { voteRules } from './decisions.ts';
import { interpolate, translatePlural } from '../../i18n/plural.ts';
import type { MoveId, Msg, ProgressInput, ProgressView, ShortInput } from '../../types/pathway.ts';

const T: Timetable = {
  v: 1,
  kind: 'two',
  agreeBy: '2027-01-08T15:00:00.000Z', // Fri 8 Jan, 18:00 EAT
  solutionsUntil: '2027-01-15T15:00:00.000Z', // Fri 15 Jan
  voteUntil: '2027-01-20T15:00:00.000Z', // Wed 20 Jan
};
const BEFORE = '2027-01-05T09:00:00.000Z';
const AFTER = '2027-01-08T16:00:00.000Z';
const LATE = '2027-01-15T16:00:00.000Z';
/** The dates here are of 2027, read in 2027: a date of the current year names no year. */
const AT_2027 = () => Date.parse('2027-06-01T00:00:00Z');
const FMT = shortFormat(pathwayFormat('en', undefined, 'Africa/Nairobi', AT_2027), (_key, en) => en ?? '');
const AGREE = 'Fri 8 Jan, 18:00 EAT';
const VOTE = 'Fri 15 Jan, 18:00 EAT';

type Over = Partial<Omit<ProgressInput, 'me' | 'counts' | 'vote' | 'short'>> & {
  me?: Partial<ProgressInput['me']>;
  counts?: Partial<ProgressInput['counts']>;
  vote?: Partial<ProgressInput['vote']>;
  short?: Partial<ShortInput>;
};

function input(over: Over = {}): ProgressInput {
  const { me, counts, vote, short, ...rest } = over;
  const members = counts?.members ?? 11;
  return {
    stage: 'problem',
    person: 'member',
    isMover: false,
    movers: 'Amina Wanjiru and Tomás Gil',
    firstMover: 'Amina',
    plannedUntil: rest.stage === 'proposals' ? T.solutionsUntil : T.agreeBy,
    rules: voteRules('A'),
    voteRule: 'verified',
    secretOffered: true,
    community: 'Kibera Water',
    now: BEFORE,
    ...rest,
    me: { seconded: null, voted: false, vouches: 0, vouchesNeeded: 2, ...me },
    counts: {
      members, seconds: 1, needed: shortSecondsNeeded(members), causes: 4, solutions: 3, onBallot: 2,
      voters: 2, canVote: 5, roll: 4, ...counts,
    },
    vote: { mode: null, closesAt: null, close: 'none', closed: false, counted: false, outcome: null, lastChange: null, ...vote },
    short: { timetable: T, opening: false, moversOr: 'Amina Wanjiru or Tomás Gil', starter: 'Amina Wanjiru', ...short },
  };
}

const say = (m: Msg): string =>
  m.count === undefined ? interpolate(m.en, m.params) : translatePlural({}, 'en', m.key, m.count, { one: m.en, other: m.en }, m.params);
const box = (over: Over = {}, coAuthors: 'A' | 'B' = 'A') => progress(input(over), FMT, coAuthors);
const status = (v: ProgressView) => v.status.map(say).join(' ');
const you = (v: ProgressView) => (v.you ? say(v.you) : null);
const waits = (v: ProgressView) => (v.authorRow?.disabledReason ? say(v.authorRow.disabledReason) : null);
const STARTER: Over = { person: 'author', isMover: true };
const COAUTHOR: Over = { person: 'member', isMover: true, otherMovers: 'Amina Wanjiru' };

// ---------------------------------------------------------------------------
// Problem: 11 members, so three people besides the starter.

const FEW = 'People who say it matters: 1. Needed: 3, not counting Amina Wanjiru.';
const MET = 'Enough people say it matters: 3, not counting Amina Wanjiru.';
const STILL = `The date to agree by was ${AGREE}. Not enough people have agreed yet, so the issue stays open here.`;
const WAS = `The date to agree by was ${AGREE}.`;
const BY = 'Amina Wanjiru or Tomás Gil';

interface Row { name: string; over: Over; everyone: string; mover: string; own: string; waits: string | null; remind: boolean }
const PROBLEM: Row[] = [
  {
    name: 'not enough, before the date', over: {},
    everyone: `${FEW} Next: Solutions, from ${AGREE}, once enough people agree.`,
    mover: FEW, own: 'Others who say it matters: 1 of 3 needed.',
    waits: `Solutions can open from ${AGREE}, once 2 more people agree.`, remind: false,
  },
  {
    name: 'enough, before the date', over: { counts: { seconds: 3 } },
    everyone: `${MET} Next: Solutions. ${BY} can open them from ${AGREE}.`,
    mover: MET, own: 'Enough others say it matters: 3.',
    waits: `You can open solutions from ${AGREE}.`, remind: false,
  },
  {
    name: 'not enough, date passed', over: { now: AFTER },
    everyone: `${FEW} ${STILL}`,
    mover: `${FEW} ${WAS}`, own: `Others who say it matters: 1 of 3 needed. ${WAS}`,
    waits: 'Solutions can open once 2 more people agree.', remind: false,
  },
  {
    name: 'enough, date passed', over: { now: AFTER, counts: { seconds: 3 } },
    everyone: `${MET} Waiting for ${BY} to open solutions.`,
    mover: MET, own: 'Enough others say it matters: 3.',
    waits: null, remind: true,
  },
];

test('Problem, everyone who does not move it on', () => {
  for (const row of PROBLEM) {
    for (const person of ['member', 'unverified', 'nonMember', 'organisation'] as const) {
      const v = box({ ...row.over, person });
      assert.equal(say(v.heading), 'Does this matter to you?');
      assert.equal(status(v), row.everyone, `${row.name}, ${person}`);
      assert.equal(v.authorRow, null);
      assert.equal(v.verifyLine, null);
      const takesPart = person === 'member' || person === 'unverified';
      assert.equal(v.remind, row.remind && takesPart, `${row.name}, ${person}`);
      assert.equal(v.action, takesPart ? 'second' : person === 'nonMember' ? 'join' : null);
      if (person === 'nonMember') assert.equal(you(v), 'To take part, join Kibera Water.');
      if (person === 'organisation') assert.equal(you(v), say(BOX.organisation()));
    }
  }
});

test('Problem, the starter and a co-author: their count, and why the button waits', () => {
  for (const row of PROBLEM) {
    const own = box({ ...row.over, ...STARTER });
    const co = box({ ...row.over, ...COAUTHOR });
    assert.equal(status(own), row.own, row.name);
    assert.equal(status(co), row.mover, row.name);
    for (const v of [own, co]) {
      assert.equal(v.authorRow!.move, 'openSolutions');
      assert.equal(say(MOVING.label(v.authorRow!.move!)), 'Open solutions');
      assert.equal(waits(v), row.waits, row.name);
      assert.equal(v.remind, false);
      assert.equal(v.action, 'second');
    }
    assert.equal(say(own.authorRow!.sentence!), 'Only you can move this issue to the next step.');
    assert.equal(say(co.authorRow!.sentence!), 'Only you and Amina Wanjiru can move this issue to the next step.');
    assert.deepEqual(own.authorRow!.more, ['moveDate', 'editProblem', 'addMover', 'tellMembers']);
    assert.deepEqual(co.authorRow!.more, ['moveDate', 'editProblem', 'tellMembers']);
  }
});

test('Problem, what the reader said', () => {
  assert.equal(you(box()), 'Say so if it does. Others see your name. You can undo it.');
  assert.equal(you(box({ me: { seconded: 'up' } })), 'You said it matters to you. You can undo it.');
  assert.equal(you(box({ me: { seconded: 'down' } })), 'You said it is not for you. You can undo it.');
});

test('Problem, a starter whose name is not known', () => {
  const short = { starter: '' };
  assert.ok(status(box({ short })).startsWith('People who say it matters: 1. Needed: 3, not counting the person who started it.'));
  assert.ok(status(box({ short, counts: { seconds: 3 } })).startsWith('Enough people say it matters: 3, not counting the person who started it.'));
});

test('Problem, exactly at the date it has passed; a moment before it has not', () => {
  const counts = { seconds: 3 };
  assert.equal(waits(box({ ...STARTER, counts, now: T.agreeBy })), null);
  assert.equal(waits(box({ ...STARTER, counts, now: '2027-01-08T14:59:59.999Z' })), `You can open solutions from ${AGREE}.`);
  assert.equal(box({ counts, now: T.agreeBy }).remind, true);
});

test('Problem, one person short, by the size of the community', () => {
  for (const [members, needed] of [[2, 1], [5, 2], [10, 2], [11, 3], [100, 20]]) {
    const short1 = box({ ...STARTER, now: AFTER, counts: { members, seconds: needed - 1 } });
    assert.equal(waits(short1), 'Solutions can open once 1 more person agrees.', `${members} members`);
    assert.equal(waits(box({ ...STARTER, counts: { members, seconds: needed - 1 } })), `Solutions can open from ${AGREE}, once 1 more person agrees.`);
    assert.equal(waits(box({ ...STARTER, now: AFTER, counts: { members, seconds: needed } })), null, `${members} members`);
  }
});

test('Problem, a community of one: nobody else has to agree', () => {
  const alone = { members: 1, seconds: 0 };
  const line = 'You are the only member here, so nobody else has to agree.';
  const before = box({ ...STARTER, counts: alone });
  assert.equal(status(before), line);
  assert.equal(waits(before), `You can open solutions from ${AGREE}.`);
  const after = box({ ...STARTER, counts: alone, now: AFTER });
  assert.equal(status(after), line);
  assert.equal(waits(after), null);
  // Someone outside it is not told that they are a member.
  assert.equal(status(box({ person: 'nonMember', counts: alone })).includes('only member'), false);
});

test('Problem, members that could not be counted: no count, and never enough', () => {
  const counts = { members: 0, seconds: 0 };
  assert.equal(status(box({ counts })), `Next: Solutions, from ${AGREE}, once enough people agree.`);
  assert.equal(status(box({ counts, now: AFTER })), '');
  assert.equal(box({ counts, now: AFTER }).remind, false);
  assert.equal(waits(box({ ...STARTER, counts, now: AFTER })), 'Solutions can open once 1 more person agrees.');
});

test('the co-author offer: the starter only, at Problem, while there is none', () => {
  const offer = (over: Over, letter: 'A' | 'B' = 'A') => box(over, letter).authorRow!.offerCoAuthor;
  assert.equal(say(offer(STARTER)!), 'If you are away, nobody can move it on.');
  assert.equal(offer({ ...STARTER, otherMovers: 'Tomás Gil' }), null);
  assert.equal(offer(COAUTHOR), null);
  assert.equal(offer(STARTER, 'B'), null);
  assert.equal(offer({ ...STARTER, stage: 'proposals' }), null);
  // A five-step issue's row does not carry the field at all.
  const five = progress({ ...input(STARTER), short: undefined }, FMT);
  assert.equal('offerCoAuthor' in five.authorRow!, false);
});

// ---------------------------------------------------------------------------
// Solutions

const COUNT = 'Solutions so far: 3. On the ballot: 2.';
const HALF = 'Members can add solutions now. Finish opening them, so the vote can start later.';

test('Solutions, everyone who does not move it on, opened in full or by half', () => {
  for (const opening of [false, true]) {
    for (const person of ['member', 'unverified', 'nonMember', 'organisation'] as const) {
      const at = (now: string) => box({ stage: 'proposals', person, now, short: { opening } });
      assert.equal(status(at(BEFORE)), `${COUNT} ${BY} can start the vote from ${VOTE}. Solutions stay open until then.`);
      assert.equal(status(at(LATE)), `${COUNT} Waiting for ${BY} to start the vote. Solutions stay open until then.`);
      assert.equal(at(BEFORE).remind, false);
      const takesPart = person === 'member' || person === 'unverified';
      assert.equal(at(LATE).remind, takesPart);
      assert.equal(at(T.solutionsUntil).remind, takesPart);
      assert.equal(at(LATE).action, takesPart ? 'addSolution' : person === 'nonMember' ? 'join' : null);
      assert.equal(!!at(BEFORE).verifyLine, person === 'unverified');
    }
  }
  const v = box({ stage: 'proposals' });
  assert.equal(say(v.heading), 'What would solve it?');
  assert.equal(you(v), 'Add a solution, or back the ones you want on the ballot.');
});

test('Solutions, the starter and a co-author', () => {
  for (const who of [STARTER, COAUTHOR]) {
    const before = box({ stage: 'proposals', ...who });
    assert.equal(status(before), COUNT);
    assert.equal(before.authorRow!.move, 'startVote');
    assert.equal(waits(before), `You can start the vote from ${VOTE}.`);
    const after = box({ stage: 'proposals', ...who, now: LATE });
    assert.equal(status(after), `${COUNT} The vote was planned for ${VOTE}. Solutions stay open until you start it.`);
    assert.equal(waits(after), null);
    assert.equal(waits(box({ stage: 'proposals', ...who, now: T.solutionsUntil })), null);
    // After the date, what refuses any vote refuses this one.
    assert.equal(waits(box({ stage: 'proposals', ...who, now: LATE, counts: { solutions: 0 } })), say(MOVING.refuseNoSolutions()));
    assert.equal(waits(box({ stage: 'proposals', ...who, now: LATE, counts: { onBallot: 0 } })), say(MOVING.refuseEmptyBallot()));
    // Before it, the date is the reason.
    assert.equal(waits(box({ stage: 'proposals', ...who, counts: { solutions: 0 } })), `You can start the vote from ${VOTE}.`);
    for (const now of [BEFORE, LATE]) {
      const half = box({ stage: 'proposals', ...who, now, short: { opening: true }, counts: { solutions: 0 } });
      assert.equal(half.authorRow!.move, 'finishSolutions');
      assert.equal(say(MOVING.label('finishSolutions')), 'Finish opening solutions');
      assert.equal(waits(half), null);
      assert.equal(status(half), `Solutions so far: 0. On the ballot: 2. ${HALF}`);
    }
  }
  assert.deepEqual(box({ stage: 'proposals', ...STARTER }).authorRow!.more, ['moveDate', 'addMover', 'tellMembers']);
  assert.deepEqual(box({ stage: 'proposals', ...COAUTHOR }).authorRow!.more, ['moveDate', 'tellMembers']);
});

// ---------------------------------------------------------------------------
// Vote and result

test('the Vote and the result say what they say on any issue', () => {
  const open = { mode: 'open' as const, close: 'fixed' as const, closesAt: T.voteUntil };
  for (const who of [{}, STARTER, COAUTHOR, { person: 'unverified' as const }, { person: 'nonMember' as const }]) {
    for (const [stage, vote] of [['vote', open], ['mandate', { ...open, outcome: 'winner' as const }], ['mandate', { ...open, outcome: 'tied' as const }]] as const) {
      const short = input({ ...who, stage, vote, now: LATE });
      const mine = progress(short, FMT);
      const five = progress({ ...short, short: undefined }, FMT);
      if (mine.authorRow) {
        assert.equal(mine.authorRow.offerCoAuthor, null);
        delete mine.authorRow.offerCoAuthor;
      }
      assert.deepEqual(mine, five);
    }
  }
});

// ---------------------------------------------------------------------------
// The moves

test('the next step and the move, by step', () => {
  assert.equal(nextShown(input()), 'proposals');
  assert.equal(nextShown(input({ stage: 'proposals' })), 'vote');
  assert.equal(nextShown(input({ stage: 'vote' })), 'mandate');
  assert.equal(nextShown(input({ stage: 'mandate' })), null);
  assert.equal(nextShown({ ...input(), short: undefined }), 'discussion');
  assert.equal(nextMove(input()), 'openSolutions');
  assert.equal(nextMove(input({ stage: 'proposals', short: { opening: true } })), 'finishSolutions');
  assert.equal(nextMove(input({ stage: 'proposals' })), 'startVote');
  assert.equal(nextMove(input({ stage: 'mandate' })), null);
});

const effects = (move: MoveId, over: Over, facts: MoveFacts = {}) => {
  const e = moveEffects(move, input(over), facts, FMT);
  return { does: e.does.map(say), warnings: e.warnings.map(say), refusal: e.refusal ? say(e.refusal) : null };
};
const OPENS = [
  'Members can add solutions and back them. Causes stay open until the vote starts.',
  'Nobody can say it matters after this, and the problem text can no longer be edited.',
];

test('Open solutions: what it does, the warning, when the vote can start', () => {
  const ready: Over = { ...STARTER, now: AFTER, counts: { seconds: 3 } };
  assert.deepEqual(effects('openSolutions', ready, { causes: 2, solutionsUntil: T.solutionsUntil }), {
    does: [...OPENS, `You can start the vote from ${VOTE}.`], warnings: [], refusal: null,
  });
  assert.deepEqual(effects('openSolutions', ready, { causes: 0 }).warnings, ['No causes yet. Solutions will not answer a cause.']);
  // Causes that could not be counted never stop it.
  assert.deepEqual(effects('openSolutions', ready, { causes: null }), {
    does: [...OPENS, `You can start the vote from ${VOTE}.`],
    warnings: ['We could not count the causes just now, so there may be none yet.'], refusal: null,
  });
  assert.deepEqual(effects('openSolutions', ready).warnings, []);
  // Without the fact, the date is worked out: two days late, seven days from then.
  assert.equal(effects('openSolutions', { ...ready, now: '2027-01-10T15:00:00.000Z' }).does[2], 'You can start the vote from Sun 17 Jan, 18:00 EAT.');
  const early = effects('openSolutions', { ...ready, now: BEFORE });
  assert.deepEqual(early, { does: [], warnings: [], refusal: `You can open solutions from ${AGREE}.` });
});

test('Finish opening solutions is never refused', () => {
  for (const now of [BEFORE, LATE]) {
    assert.deepEqual(effects('finishSolutions', { ...STARTER, stage: 'proposals', now, short: { opening: true }, counts: { seconds: 0, solutions: 0 } }), {
      does: ['Members can already add and back solutions. This makes the vote possible.'], warnings: [], refusal: null,
    });
  }
});

test('Start the vote waits for its date, then does what it does on any issue', () => {
  const facts: MoveFacts = { ballot: { on: ['a', 'b'], off: [] }, labels: { a: 'A', b: 'B' } };
  assert.equal(effects('startVote', { stage: 'proposals' }, facts).refusal, `You can start the vote from ${VOTE}.`);
  const short = input({ stage: 'proposals', now: LATE });
  assert.equal(moveRefusal('startVote', short, facts, FMT), null);
  assert.deepEqual(moveEffects('startVote', short, facts, FMT), moveEffects('startVote', { ...short, short: undefined }, facts, FMT));
});

// ---------------------------------------------------------------------------
// Words

test('step names and "or" in the reader\'s language', () => {
  const steps = ['problem', 'discussion', 'proposals', 'vote', 'mandate'] as const;
  assert.deepEqual(steps.map((s) => FMT.stage(s)), ['Problem', 'Solutions', 'Solutions', 'Vote', 'Result']);
  const plain = pathwayFormat('en', undefined, 'Africa/Nairobi', AT_2027);
  assert.equal(FMT.time(T.agreeBy), plain.time(T.agreeBy));
  assert.equal(FMT.quote('x'), plain.quote('x'));
  assert.equal(eitherOf(['Amina'], 'en'), 'Amina');
  assert.equal(eitherOf(['Amina', 'Tomás'], 'en'), 'Amina or Tomás');
  assert.equal(eitherOf(['Amina', 'Tomás', 'Joy'], 'en'), 'Amina, Tomás or Joy');
  assert.equal(eitherOf(['Amina', 'Tomás'], 'fr'), 'Amina ou Tomás');
  assert.equal(eitherOf(['Amina', 'Tomás'], 'sw'), 'Amina au Tomás');
  const { ListFormat } = Intl;
  try {
    (Intl as { ListFormat?: unknown }).ListFormat = undefined;
    assert.equal(eitherOf(['Amina', 'Tomás'], 'en'), 'Amina, Tomás');
  } finally {
    (Intl as { ListFormat?: unknown }).ListFormat = ListFormat;
  }
});

test('no sentence here holds a long dash, says "decided" or leaves a gap', () => {
  const d = AGREE;
  const all: Msg[] = [
    SHORT.matterHeading(), SHORT.matterYou(), SHORT.matterYouUp(), SHORT.matterYes(), SHORT.matterAlone(),
    ...['Amina', 'you', ''].flatMap((s) => [SHORT.matters(1, 2, s), SHORT.mattersMet(2, s)]),
    SHORT.nextIfAgreed(d), SHORT.nextOpens(BY, d), SHORT.stillOpen(d), SHORT.agreeByWas(d), SHORT.waitOpen(BY), SHORT.boxVoteFrom(BY, d), SHORT.waitVote(BY),
    SHORT.voteCould(d), SHORT.halfOpen(), SHORT.coAuthorWhy(), SHORT.coAuthorAdd(),
    ...[1, 2].flatMap((k) => [SHORT.needDate(k, d), SHORT.needOnly(k)]),
    SHORT.dateOnly(d), SHORT.moveVoteFrom(d), SHORT.opens(), SHORT.opensClosed(), SHORT.voteThen(d), SHORT.twoPasskeys(), SHORT.finishDoes(),
    SHORT.halfDone(), SHORT.notMoved(), SHORT.causesUnread(), SHORT.opened(), SHORT.datesUnsaved(), MOVING.label('openSolutions'), MOVING.label('finishSolutions'),
  ];
  // Every function of SHORT is in the list above.
  assert.equal(new Set(all.map((m) => m.key)).size, Object.keys(SHORT).length + 4 + 2);
  for (const m of all) {
    const text = say(m);
    assert.equal(/[\u2013\u2014]|decided|secure|\{\w+\}/i.test(text), false, text);
    assert.ok(m.key.startsWith('council.p.'), m.key);
  }
});

test('the result: someone who agreed reads so, and is offered a pledge only when they have none', () => {
  const won = { stage: 'mandate', vote: { outcome: 'winner' } } as const;
  const fresh = box({ ...won, me: { agreed: false, pledged: false } });
  assert.equal(fresh.action, 'backMandate');
  const agreed = box({ ...won, me: { agreed: true, pledged: false } });
  assert.equal(you(agreed), 'You agree with the result.');
  assert.equal(agreed.action, 'pledge');
  assert.equal(status(agreed), status(fresh));
  // An open pledge, or pledges that are not read yet: nothing is offered.
  assert.equal(box({ ...won, me: { agreed: true, pledged: true } }).action, null);
  assert.equal(box({ ...won, me: { agreed: true, pledged: null } }).action, null);
  // Whoever cannot act keeps their own sentence, and a tie has nothing to agree with.
  assert.equal(box({ ...won, person: 'nonMember', me: { agreed: true, pledged: false } }).action, 'join');
  assert.equal(box({ stage: 'mandate', vote: { outcome: 'tied' }, me: { agreed: true, pledged: false } }).action, null);
});

test('planned dates: a day each, with the time where two fall on one day in the reader\'s zone', () => {
  assert.deepEqual(plannedDays([T.agreeBy, T.solutionsUntil, T.voteUntil], FMT), ['Fri 8 Jan', 'Fri 15 Jan', 'Wed 20 Jan']);
  const oneDay = ['2027-01-08T07:00:00.000Z', '2027-01-08T15:00:00.000Z', '2027-01-09T15:00:00.000Z'];
  assert.deepEqual(plannedDays(oneDay, FMT), ['Fri 8 Jan, 10:00 EAT', AGREE, 'Sat 9 Jan']);
  // The same moments on two days somewhere else.
  assert.deepEqual(plannedDays(oneDay.slice(0, 2), pathwayFormat('en', undefined, 'Pacific/Auckland', AT_2027)), ['Fri 8 Jan', 'Sat 9 Jan']);
});

test('while the page still shows a step the issue has left, that step asks for nothing more', () => {
  const agreed = leftStepView(box({ now: AFTER, counts: { seconds: 3 } }));
  assert.equal(status(agreed), MET);
  assert.deepEqual([you(agreed), agreed.action, agreed.remind, agreed.authorRow], [null, null, false, null]);
  const solutions = leftStepView(box({ stage: 'proposals', now: LATE }));
  assert.doesNotMatch(status(solutions), /Waiting|vote/i);
  assert.equal(solutions.action, null);
  // The people who move it on keep their row, without the move of the step before.
  const mover = leftStepView(box({ ...STARTER, now: AFTER, counts: { seconds: 3 } }));
  assert.deepEqual([mover.authorRow?.move, mover.authorRow?.disabledReason], [null, null]);
  // What holds at every step stays.
  assert.equal(leftStepView(box({ person: 'nonMember' })).action, 'join');
});
