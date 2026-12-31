// The mandate's record (PLAN.md 5.2 W1-G): outcome, options, dates, ending, audit, quote.
//   npm run test:pathway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AGREES,
  AGREE_RULE,
  agreesByCountry,
  auditLines,
  dateLines,
  endingLines,
  mandateRecord,
  methodLine,
  noWinnerLine,
  optionLines,
  optionText,
  needsVoterList,
  quoteText,
  reachLines,
  signsOf,
  tookPartLines,
  tookPartMore,
  tookPartOf,
  votedLines,
  type MandateRecordInput,
  type RecordWords,
  type TookPart,
  type TookPartInput,
} from './mandateRecord.ts';
import { makeVotePlan, extendClose, parseStageLog, stageLogValue, type VotePlanRead } from './plan.ts';
import { issueCommentsOf } from './pledges.ts';
import { pathwayFormat, shortFormat } from './progressMessages.ts';
import { voteRules } from './decisions.ts';
import type { Allocations } from './ballotRule.ts';
import { interpolate, translatePlural } from '../../i18n/plural.ts';
import frMandate from '../../i18n/pathway/fr.mandate.ts';
import swMandate from '../../i18n/pathway/sw.mandate.ts';
import frCouncil from '../../i18n/council/fr-a.ts';
import swCouncil from '../../i18n/council/sw-a.ts';
import frResult from '../../i18n/council/fr-r.ts';
import swResult from '../../i18n/council/sw-r.ts';
import frShown from '../../i18n/council/fr-v.ts';
import swShown from '../../i18n/council/sw-v.ts';
import type { Dictionary, Locale } from '../../i18n/types.ts';
import type { Msg, StageLogEntry, VotePlan, VotePlanV1 } from '../../types/pathway.ts';

const AMINA = '0xAaAa000000000000000000000000000000000001';
const BEN = '0xBbBb000000000000000000000000000000000003';
const T0 = '2027-01-04T15:00:00.000Z'; // Mon 4 Jan, 18:00 EAT
const iso = (hours: number) => new Date(Date.parse(T0) + hours * 3600_000).toISOString();
/** The dates here are of 2027, read in 2027: a date of the current year names no year. */
const AT_2027 = () => Date.parse('2027-06-01T00:00:00Z');
const FMT = pathwayFormat('en', undefined, 'Africa/Nairobi', AT_2027);
const CAST_10 = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`ballot-${i + 1}`, {}]));
const DICTS: Record<Locale, Dictionary> = { en: {}, fr: { ...frMandate, ...frCouncil, ...frResult, ...frShown }, sw: { ...swMandate, ...swCouncil, ...swResult, ...swShown } };

function say(m: Msg, lang: Locale = 'en'): string {
  const dict = DICTS[lang];
  return m.count === undefined
    ? interpolate(dict[m.key] ?? m.en, m.params)
    : translatePlural(dict, lang, m.key, m.count, { one: m.en, other: m.en }, m.params);
}
const t = ((_key: string, en: string, vars?: Record<string, string | number>) => interpolate(en, vars)) as never;
const tn = ((_key: string, n: number, forms: { one: string; other: string }, vars?: Record<string, string | number>) =>
  interpolate(n === 1 ? forms.one : forms.other, { n, ...vars })) as never;

const SOLUTIONS = {
  '1': { id: '1', text: 'Clean the well.', author: AMINA, timestamp: 1, metrics: ['Days with clean water'], commitments: ['The chief calls the repair team'] },
  '2': { id: '2', text: 'Dig a new well', author: BEN, timestamp: 2 },
  '3': { id: '3', text: 'Buy filters', author: BEN, timestamp: 3 },
};

const NAMES: Record<string, string> = { [AMINA]: 'Amina Wanjiru', [BEN]: 'Ben Otieno' };
const WORDS: RecordWords = {
  community: 'Kibera Water',
  title: 'Our well is dirty.',
  link: 'https://gloki.example/mandate/c/i',
  fmt: FMT,
  fullDay: (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Nairobi' }).format(new Date(iso)),
  name: (id) => NAMES[id] ?? 'A member',
};

function planned(over: Partial<Parameters<typeof makeVotePlan>[0]> = {}): VotePlanV1 {
  const r = makeVotePlan({
    mode: 'open', rules: voteRules('A'), closesAt: iso(120), setAt: T0, setBy: AMINA,
    ballot: { ballot: ['1', '2'], leftOff: [{ id: '3', why: 'noBacker' }] }, ...over,
  });
  assert.equal(r.ok, true);
  return (r as { plan: VotePlanV1 }).plan;
}
const asRead = (plan: VotePlanV1 | null): VotePlanRead => (plan ? { kind: 'plan', plan } : { kind: 'none' });

function input(over: Partial<MandateRecordInput> = {}): MandateRecordInput {
  return {
    plan: { kind: 'none' },
    log: [],
    secret: false,
    solutions: SOLUTIONS,
    results: { '1': 5, '2': 3 },
    allocations: { a: { '1': 16 }, b: { '1': 1, '2': 4 }, c: { '2': 1 } },
    credits: 100,
    ...over,
  };
}

const LOG: StageLogEntry[] = [
  { stage: 'discussion', at: iso(-72), by: AMINA },
  { stage: 'proposals', at: iso(-48), by: BEN },
  { stage: 'vote', at: T0, by: AMINA },
  { stage: 'mandate', at: iso(120), by: AMINA, eligible: 9, voters: 3, nonVerifiedBallots: 0, offBallotBallots: 0, ended: 'atClose' },
];

test('an older vote: today\'s count, a winner, and the record says what it does not know', () => {
  const rec = mandateRecord(input());
  assert.equal(rec.outcome, 'winner');
  assert.equal(rec.winner?.id, '1');
  assert.equal(rec.voters, 3);
  assert.equal(rec.eligible, null);
  assert.deepEqual(rec.options.map((o) => [o.id, o.hearts, o.people]), [['1', 5, 2], ['2', 3, 2], ['3', 0, 0]]);
  assert.deepEqual(votedLines(rec, WORDS).map((m) => say(m)), [
    '3 people voted in Kibera Water.',
    'How many members could vote was not recorded when the vote ended.',
  ]);
  assert.deepEqual(reachLines(rec, WORDS).map((m) => say(m)), [
    'Who could vote: not recorded.',
    'Who voted: 3.',
    'Open vote: anyone who can read this issue can see who voted for what.',
    'Not binding: it speaks for the people who voted.',
  ]);
  assert.equal(rec.who, 'verified');
  assert.equal(rec.notOnListBallots, null);
  assert.deepEqual(dateLines(rec, WORDS).map((m) => say(m)), ['Dates not recorded.']);
  assert.deepEqual(endingLines(rec, WORDS).map((m) => say(m)), ['How the vote ended was not recorded.']);
  assert.deepEqual(auditLines(rec, WORDS).map((m) => say(m)), [
    'Whether every ballot came from a verified member was not recorded when the vote ended.',
  ]);
  assert.equal(quoteText(t, rec, WORDS, false), 'To quote this result: Kibera Water, “Our well is dirty”, most hearts: “Clean the well”, open vote, 3 voted, not audited, not binding. https://gloki.example/mandate/c/i');
});

test('a short issue: its dates name its own steps, and solutions opened in two moves are said once', () => {
  const fmt = shortFormat(FMT, ((_key: string, en: string) => en) as never);
  const at = (stage: StageLogEntry['stage'], hours: number, by: string, members?: number): StageLogEntry =>
    ({ stage, at: iso(hours), by, ...(members === undefined ? {} : { members }) });
  const log = [at('discussion', -72, AMINA, 14), at('proposals', -71, BEN), at('vote', 0, AMINA), at('mandate', 120, AMINA)];
  const rec = mandateRecord(input({ log }));
  assert.deepEqual(dateLines(rec, { ...WORDS, fmt }).map((m) => say(m)).slice(0, -1), [
    'Moved to Solutions on Fri 1 Jan by Amina Wanjiru.',
    'Moved to Vote on Mon 4 Jan by Amina Wanjiru.',
    'Moved to Result on Sat 9 Jan by Amina Wanjiru.',
  ]);
  // The count written when the issue left Problem comes back from the stored property, on either entry.
  const again = [at('proposals', -72, AMINA, 14), at('proposals', -71, BEN), at('vote', 0, AMINA)];
  for (const stored of [log, [again[0], again[2]], again]) {
    const took = tookPartOf({ seconders: [AMINA, BEN], starter: AMINA, log: parseStageLog(stageLogValue(stored)), memberIds: null, short: true, comments: [] });
    assert.equal(took.members, 14);
    assert.equal(say(tookPartLines(rec, took)[0]), '1 of 14 members said the problem matters (3 were needed).');
  }
});

test('a planned open vote: the ballot\'s hearts only, the recorded counts, dates and ending', () => {
  const plan = planned();
  // Ballot c gave a heart to "Buy filters", which was not on the ballot: not counted.
  const rec = mandateRecord(input({ plan: asRead(plan), log: LOG, allocations: { a: { '1': 16 }, b: { '1': 1, '2': 4 }, c: { '3': 9 } } }));
  assert.equal(rec.outcome, 'winner');
  assert.deepEqual(rec.options.map((o) => [o.id, o.hearts, o.people]), [['1', 5, 2], ['2', 2, 1]]);
  assert.equal(rec.offBallotBallots, 1);
  assert.deepEqual(votedLines(rec, WORDS).map((m) => say(m)), ['3 of the 9 verified members who could vote in Kibera Water voted.']);
  assert.equal(say(reachLines(rec, WORDS)[0]), 'Who could vote: 9 verified members of Kibera Water.');
  assert.equal(say(reachLines(rec, WORDS)[1]), 'Verified means that people who know them vouched that they are real.');
  assert.deepEqual(dateLines(rec, WORDS).map((m) => say(m)), [
    'Moved to Causes on Fri 1 Jan by Amina Wanjiru.',
    'Moved to Solutions on Sat 2 Jan by Ben Otieno.',
    'Moved to Vote on Mon 4 Jan by Amina Wanjiru.',
    'Moved to Mandate on Sat 9 Jan by Amina Wanjiru.',
    'Dates as recorded by the app of the person who moved the issue on.',
  ]);
  assert.deepEqual(endingLines(rec, WORDS).map((m) => say(m)), [
    'Voting closed Sat 9 Jan, 18:00 EAT, as set when it started.',
    'The closing time was kept by the Gloki app.',
  ]);
  assert.deepEqual(auditLines(rec, WORDS).map((m) => say(m)), [
    'All 3 ballots came from verified members of Kibera Water.',
    '1 ballot gave hearts to solutions that were not on the ballot. Those hearts are not counted.',
  ]);
  assert.equal(quoteText(t, rec, WORDS, false), 'To quote this result: Kibera Water, “Our well is dirty”, most hearts: “Clean the well”, 9 January 2027, open vote, 3 of 9 voted, not audited, not binding. https://gloki.example/mandate/c/i');
});

test('an open vote of verified members that closed by itself says how many could vote when it started', () => {
  const alone = LOG.slice(0, 3);
  const allocations = { a: { '1': 16 }, b: { '1': 1 } };
  const rec = mandateRecord(input({ plan: asRead(planned({ couldVote: 3 })), log: alone, allocations, byItself: true }));
  assert.deepEqual([rec.eligible, rec.couldVoteAtStart], [null, 3]);
  assert.deepEqual(votedLines(rec, WORDS).map((m) => say(m)), [
    '2 people voted in Kibera Water.',
    'Only verified members could vote: 3 when the vote started.',
  ]);
  assert.deepEqual(reachLines(rec, WORDS).map((m) => say(m)).slice(0, 3), [
    'Who could vote: verified members of Kibera Water, 3 when the vote started.',
    'Verified means that people who know them vouched that they are real.',
    'Who voted: 2.',
  ]);
  // A plan from before says what it did; a count recorded at the end, a secret vote's roll and a demo community's own rule stand.
  assert.equal(say(reachLines(mandateRecord(input({ plan: asRead(planned()), log: alone })), WORDS)[0]), 'Who could vote: not recorded.');
  const ended = mandateRecord(input({ plan: asRead(planned({ couldVote: 3 })), log: LOG }));
  assert.deepEqual([ended.eligible, ended.couldVoteAtStart], [9, null]);
  const secret = mandateRecord(input({ plan: asRead(planned({ couldVote: 3, mode: 'secret' })), log: alone, secret: true, roll: 2 }));
  assert.deepEqual([secret.eligible, secret.couldVoteAtStart], [2, null]);
  assert.equal(mandateRecord(input({ plan: asRead(planned({ couldVote: 3 })), log: alone, who: null })).couldVoteAtStart, null);
});

test('a fixed close that was moved later: every change, from and to, by its mover', () => {
  let plan = planned();
  const once = extendClose(plan, { at: iso(24), by: BEN, closesAt: iso(144) });
  assert.equal(once.ok, true);
  plan = (once as { plan: VotePlanV1 }).plan;
  const rec = mandateRecord(input({ plan: asRead(plan), log: [{ ...LOG[3], at: iso(144) }] }));
  assert.equal(rec.closesAt, iso(144));
  assert.deepEqual(endingLines(rec, WORDS).map((m) => say(m)), [
    'Voting closed Sun 10 Jan, 18:00 EAT, as set when it started.',
    'The closing time was kept by the Gloki app.',
    'The closing time was moved from Sat 9 Jan, 18:00 EAT to Sun 10 Jan, 18:00 EAT by Ben Otieno.',
  ]);
});

test('ended by a mover: with a planned close, and with none', () => {
  const advisory = planned({ rules: { ...voteRules('A'), close: 'advisory' }, closesAt: iso(120) });
  const byMover: StageLogEntry = { stage: 'mandate', at: iso(50), by: AMINA, eligible: 9, voters: 3, nonVerifiedBallots: 1, ended: 'byMover' };
  const rec = mandateRecord(input({ plan: asRead(advisory), log: [byMover] }));
  assert.deepEqual(endingLines(rec, WORDS).map((m) => say(m)), [
    'Ended by Amina Wanjiru on Wed 6 Jan, 20:00 EAT. It was planned to close Sat 9 Jan, 18:00 EAT.',
  ]);
  assert.equal(say(auditLines(rec, WORDS)[0]), '1 of the 3 ballots came from accounts that were not verified members when the vote ended. They are counted as the record holds them.');
  const none = mandateRecord(input({ plan: asRead(planned({ rules: { ...voteRules('A'), close: 'advisory' }, closesAt: null })), log: [byMover] }));
  assert.deepEqual(endingLines(none, WORDS).map((m) => say(m)), ['Ended by Amina Wanjiru on Wed 6 Jan, 20:00 EAT. No closing time was set.']);
  const all = mandateRecord(input({ log: [{ ...byMover, ended: 'allVoted' }] }));
  assert.deepEqual(endingLines(all, WORDS).map((m) => say(m)), ['Ended on Wed 6 Jan, 20:00 EAT, when everyone who could vote had voted.']);
});

test('an older vote with a review: the reviewed ballot, plus any solution that has hearts', () => {
  const rec = mandateRecord(input({ solutions: { ...SOLUTIONS, '2': { ...SOLUTIONS['2'], expertReviews: [{ metrics: ['Queue time'] }] } } }));
  assert.deepEqual(rec.options.map((o) => o.id), ['1', '2']);
});

test('a tie names the solutions that share first place and picks no winner', () => {
  const rec = mandateRecord(input({ results: { '1': 4, '2': 4, '3': 1 } }));
  assert.equal(rec.outcome, 'tied');
  assert.equal(rec.winner, null);
  assert.equal(say(noWinnerLine(rec, FMT)!), 'The vote was tied between “Clean the well” and “Dig a new well”, so no solution won.');
  assert.deepEqual(votedLines(rec, WORDS).map((m) => say(m)), ['3 people voted in Kibera Water.', 'How many members could vote was not recorded when the vote ended.']);
});

test('nobody voted; people voted and gave no heart', () => {
  const empty = mandateRecord(input({ results: {}, allocations: {} }));
  assert.equal(empty.outcome, 'empty');
  assert.equal(say(noWinnerLine(empty, FMT)!), 'Nobody voted, so there is no result.');
  assert.deepEqual(auditLines(empty, WORDS), []);
  const none = mandateRecord(input({ results: {}, allocations: { a: {} } }));
  assert.equal(none.outcome, 'none');
  assert.equal(say(noWinnerLine(none, FMT)!), 'No solution won, so there is nothing to act on.');
  const withLog = mandateRecord(input({ results: { '1': 1, '2': 1 }, log: LOG }));
  assert.deepEqual(votedLines(withLog, WORDS).map((m) => say(m)), ['3 of the 9 verified members who could vote in Kibera Water voted.']);
});

test('a secret vote: the poll\'s totals for the ballot, no people per solution', () => {
  const plan = planned({ mode: 'secret' });
  const rec = mandateRecord(input({
    plan: asRead(plan), secret: true, log: LOG,
    results: { '1': 7, '2': 2 }, allocations: { 'ballot-1': {}, 'ballot-2': {}, 'ballot-3': {} },
  }));
  assert.equal(rec.outcome, 'winner');
  assert.deepEqual(rec.options.map((o) => [o.id, o.hearts, o.people]), [['1', 7, null], ['2', 2, null]]);
  assert.equal(rec.offBallotBallots, 0);
  const lines = optionLines(rec).map((l) => optionText(t, tn, l, FMT));
  assert.deepEqual(lines, ['“Clean the well”: 7 hearts.', '“Dig a new well”: 2 hearts.']);
});

test('an option as one sentence, with its people', () => {
  const rec = mandateRecord(input());
  assert.deepEqual(optionLines(rec).map((l) => optionText(t, tn, l, FMT)), [
    '“Clean the well”: 5 hearts from 2 people.',
    '“Dig a new well”: 3 hearts from 2 people.',
    '“Buy filters”: 0 hearts from 0 people.',
  ]);
  assert.equal(say(methodLine(100)), 'Each voter had 100 points to give as hearts; more hearts on one solution cost more.');
  assert.equal(say(methodLine(null)), 'Each voter had the same number of points to give as hearts; more hearts on one solution cost more.');
});

test('signs: the writer\'s own, then the reviews\', once each', () => {
  assert.deepEqual(signsOf({ ...SOLUTIONS['2'], expertReviews: [{ metrics: ['Days with clean water', 'Queue time'] }] }), ['Days with clean water', 'Queue time']);
  assert.deepEqual(signsOf({ ...SOLUTIONS['1'], expertReviews: [{ metrics: ['Days with clean water', 'Cost'] }] }), ['Days with clean water', 'Cost']);
  assert.deepEqual(signsOf({ ...SOLUTIONS['2'], metrics: ['Schools with water', 'now: 3 of 14', 'Queue time'], expertReviews: [{ metrics: ['now: 5', 'Cost'] }] }), ['Schools with water', 'Queue time', 'Cost']);
  assert.deepEqual(signsOf(null), []);
});

const P = (n: number) => `0x${String(n).padStart(40, 'c')}`;
function membersPlan(over: Partial<Parameters<typeof makeVotePlan>[0]> = {}): VotePlanRead {
  const r = makeVotePlan({
    mode: 'open', rules: voteRules('A'), closesAt: iso(120), setAt: T0, setBy: AMINA,
    ballot: { ballot: ['1', '2'], leftOff: [] }, who: 'members', listed: 3, recent: 1, ...over,
  });
  assert.equal(r.ok, true);
  return { kind: 'plan', plan: (r as { plan: VotePlan }).plan };
}
const VOTERS_3 = [P(1), P(2), P(3)];
const MEMBERS_LOG: StageLogEntry[] = [
  { stage: 'vote', at: T0, by: AMINA },
  { stage: 'mandate', at: iso(120), by: AMINA, eligible: 3, voters: 2, offBallotBallots: 0, notOnListBallots: 1, ended: 'atClose' },
];

test('a members vote: a ballot from outside the list is not counted, and is said', () => {
  // The fourth ballot would have turned the result: 7 hearts for the second solution.
  const allocations: Allocations = { [P(1).toLowerCase()]: { '1': 16 }, [P(2)]: { '2': 1 }, [P(4)]: { '2': 49 } };
  const rec = mandateRecord(input({ plan: membersPlan(), log: MEMBERS_LOG, results: { '1': 4, '2': 8 }, allocations, voters: VOTERS_3 }));
  assert.equal(rec.who, 'members');
  assert.equal(rec.winner?.id, '1');
  assert.deepEqual(rec.options.map((o) => [o.id, o.hearts, o.people]), [['1', 4, 1], ['2', 1, 1]]);
  assert.deepEqual([rec.ballots, rec.voters, rec.eligible, rec.recent, rec.notOnListBallots], [2, 2, 3, 1, 1]);
  assert.deepEqual(votedLines(rec, WORDS).map((m) => say(m)), ['2 of the 3 members who could vote in Kibera Water voted.']);
  assert.deepEqual(reachLines(rec, WORDS).map((m) => say(m)), [
    'Who could vote: the 3 people who were members of Kibera Water when the vote started. A member let each of them in.',
    'Who voted: 2.',
    'Open vote: anyone who can read this issue can see who voted for what.',
    '1 of the people who could vote joined in the 7 days before the vote started.',
    'Not binding: it speaks for the people who voted.',
  ]);
  // How many of them are verified, when this device knows; nothing when it does not.
  const verified = (k: number | null) => reachLines(rec, { ...WORDS, verified: k }).map((m) => say(m))[1];
  assert.equal(verified(3), 'Verified: all 3 people who could vote. People who know them vouched that they are real.');
  assert.equal(verified(2), 'Verified: 2 of the 3 people who could vote. People who know them vouched that they are real. The others came in on a member\'s word.');
  assert.equal(verified(0), 'Verified: none of the 3 people who could vote yet. Each came in on a member\'s word.');
  assert.equal(verified(null), 'Who voted: 2.');
  assert.equal(verified(4), 'Who voted: 2.');
  assert.deepEqual(auditLines(rec, WORDS).map((m) => say(m)), [
    'All 2 counted ballots came from people on the voter list.',
    '1 ballot came from a person who could not vote. It is not counted.',
  ]);
  assert.equal(quoteText(t, rec, WORDS, false), 'To quote this result: Kibera Water, “Our well is dirty”, most hearts: “Clean the well”, 9 January 2027, open vote, 2 of 3 voted, not audited, not binding. https://gloki.example/mandate/c/i');
  // Members only, or not known: neither the issue nor what won.
  for (const closed of [true, null]) {
    assert.equal(quoteText(t, rec, WORDS, closed), 'To quote this result: Kibera Water, 9 January 2027, open vote, 2 of 3 voted, not audited, not binding. https://gloki.example/mandate/c/i');
  }
});

test('a members vote whose end was not recorded still knows how many could vote; without its list there is no record', () => {
  const rec = mandateRecord(input({ plan: membersPlan({ recent: undefined }), allocations: { [P(1)]: { '1': 4 } }, voters: VOTERS_3 }));
  assert.deepEqual([rec.voters, rec.eligible, rec.recent], [1, 3, null]);
  assert.equal(reachLines(rec, WORDS).length, 4);
  assert.equal(needsVoterList(membersPlan(), false), true);
  assert.equal(needsVoterList(membersPlan({ mode: 'secret' }), true), false);
  assert.equal(needsVoterList(asRead(planned()), false), false);
  assert.equal(needsVoterList({ kind: 'none' }, false), false);
  assert.throws(() => mandateRecord(input({ plan: membersPlan(), voters: null })));
});

test('only outsiders voted in a members vote: nobody voted', () => {
  const rec = mandateRecord(input({ plan: membersPlan(), allocations: { [P(9)]: { '1': 100 } }, voters: VOTERS_3 }));
  assert.equal(rec.outcome, 'empty');
  assert.equal(rec.winner, null);
  assert.deepEqual(auditLines(rec, WORDS).map((m) => say(m)), ['1 ballot came from a person who could not vote. It is not counted.']);
});

test('a secret members vote: the poll\'s totals, and who had a ballot paper', () => {
  const plan = membersPlan({ mode: 'secret', listed: 5, recent: 2 });
  const log: StageLogEntry[] = [{ stage: 'mandate', at: iso(120), by: AMINA, eligible: 4, voters: 3, ended: 'atClose' }];
  const rec = mandateRecord(input({
    plan, secret: true, log, results: { '1': 7, '2': 2 }, allocations: { b1: {}, b2: {}, b3: {} },
  }));
  assert.equal(rec.winner?.id, '1');
  assert.deepEqual([rec.who, rec.voters, rec.eligible, rec.listed, rec.notOnListBallots], ['members', 3, 4, 5, null]);
  assert.equal(say(votedLines(rec, WORDS)[0]), '3 of the 4 members who could vote in Kibera Water voted.');
  const reach = reachLines(rec, WORDS).map((m) => say(m));
  assert.equal(reach[0], 'Who could vote: 4 of the 5 people who were members of Kibera Water when the vote started, the ones with a ballot paper. A member let each of them in.');
  assert.equal(reach[2], 'Secret vote: ballots carry no name.');
  assert.equal(reach[3], '2 of the 5 people who were members when the vote started had joined in the 7 days before.');
  assert.match(quoteText(t, rec, WORDS, false), /secret vote, 3 of 4 voted, not audited, not binding\./);
});

test('a plan this app cannot read, and a demo community open to anyone: no rule is claimed', () => {
  const unread = mandateRecord(input({ plan: { kind: 'unreadable' }, log: LOG }));
  assert.equal(unread.who, null);
  assert.equal(say(votedLines(unread, WORDS)[0]), '3 of the 9 members who could vote in Kibera Water voted.');
  assert.equal(say(reachLines(unread, WORDS)[0]), 'Who could vote: not recorded.');
  assert.equal(mandateRecord(input({ log: LOG, who: null })).who, null);
});

// ─── Who took part ─────────────────────────────────────────────────────────

const CAROL = '0xCcCc000000000000000000000000000000000004';
/** As the real layer answers `get_comments`. */
const COMMENTS = issueCommentsOf({
  1: { id: '1', author: BEN, text: 'The pump is old', parentId: '', timestamp: 1, category: '' },
  2: { id: '2', author: BEN.toLowerCase(), text: 'Nobody is paid to repair it', parentId: '', timestamp: 2, category: 'concerns' },
  3: { id: '3', author: CAROL, text: 'True', parentId: '1', timestamp: 3, category: '' },
  4: { id: '4', author: CAROL, text: '', parentId: '', timestamp: 4, category: '', deleted: true },
  5: { id: '5', author: CAROL, text: '{"v":1}', parentId: '', timestamp: 5, category: 'pledge' },
  6: { id: '6', author: CAROL, text: '{"v":1}', parentId: '5', timestamp: 6, category: 'pledge-update' },
  7: { id: '7', author: CAROL, text: 'Ready', parentId: '', timestamp: 7, category: 'ready' },
});
function took(over: Partial<TookPartInput> = {}): TookPart {
  return tookPartOf({ seconders: [BEN, CAROL], starter: AMINA, log: [{ ...LOG[0], members: 14 }], memberIds: null, short: false, comments: COMMENTS, ...over });
}
const TOOK: TookPart[] = [
  took(),
  took({ log: LOG }),
  took({ comments: [] }),
  took({ seconders: null, comments: null }),
  took({ short: true, memberIds: [BEN] }),
  took({ short: true, log: [{ ...LOG[0], members: 2 }] }),
];
const saidOf = (rec: ReturnType<typeof mandateRecord>, t: TookPart) => tookPartLines(rec, t).map((m) => say(m));
const moreOf = (rec: ReturnType<typeof mandateRecord>, t: TookPart) => tookPartMore(rec, t, WORDS).map((m) => say(m));
const STARTER_OUT = 'The starter is not counted among those who said the problem matters.';
const BINDS = 'It binds no one. Pledges bind no one either.';

test('who agreed: the starter is never counted, whatever the case of the ids', () => {
  assert.equal(took().agreed, 2);
  assert.equal(took({ seconders: [AMINA, BEN, CAROL] }).agreed, 2);
  assert.equal(took({ seconders: [AMINA.toLowerCase(), BEN, BEN.toLowerCase()] }).agreed, 1);
  assert.equal(took({ seconders: [AMINA] }).agreed, 0);
  // Not known who started it: the number could include them, so there is none.
  assert.equal(took({ starter: '' }).agreed, null);
  assert.equal(took({ seconders: null }).agreed, null);
});

test('how many members there were: as recorded when the issue left Problem, or not recorded', () => {
  const rec = mandateRecord(input());
  assert.equal(saidOf(rec, took())[0], '2 of 14 members said the problem matters.');
  assert.equal(took({ log: LOG }).members, null);
  assert.equal(saidOf(rec, took({ log: LOG }))[0], '2 people said the problem matters.');
  assert.deepEqual(moreOf(rec, took({ log: LOG })).slice(0, 2), [STARTER_OUT, 'How many members there were then was not recorded.']);
  assert.equal(saidOf(rec, took({ log: [], seconders: [BEN] }))[0], '1 person said the problem matters.');
  // A short issue goes from Problem to Solutions in one log entry.
  assert.equal(took({ log: [{ stage: 'proposals', at: T0, by: AMINA, members: 9 }] }).members, 9);
  // One whose opening stopped halfway has both: the first of them left Problem.
  assert.equal(took({ log: [{ ...LOG[0], members: 9 }, LOG[1]] }).members, 9);
  // More people than members: never "2 of 1 members".
  const one = took({ log: [{ ...LOG[0], members: 1 }] });
  assert.equal(saidOf(rec, one)[0], '2 people said the problem matters.');
  assert.deepEqual(moreOf(rec, one).slice(0, 2), [STARTER_OUT, 'Members when the issue moved on: 1.']);
  const unread = took({ seconders: null });
  assert.equal(saidOf(rec, unread)[0], 'How many people said the problem matters could not be read.');
  assert.ok(!moreOf(rec, unread).includes(STARTER_OUT));
});

test('causes: unread, none, some; replies, deleted ones and pledges are not causes', () => {
  const rec = mandateRecord(input());
  assert.deepEqual([took().causes, took().causePeople], [2, 1]);
  assert.equal(moreOf(rec, took())[1], 'Causes named: 2, by 1 person.');
  assert.equal(moreOf(rec, took({ comments: [] }))[1], 'No causes were named.');
  assert.deepEqual([took({ comments: null }).causes, took({ comments: null }).causePeople], [null, null]);
  assert.equal(moreOf(rec, took({ comments: null }))[1], 'The causes could not be read.');
});

test('who took part is four lines, whatever the vote', () => {
  const open = mandateRecord(input({ plan: asRead(planned()), log: LOG }));
  assert.deepEqual(saidOf(open, took()), [
    '2 of 14 members said the problem matters.',
    '3 of 9 verified members who could vote voted.',
    'Open vote: anyone who can read this issue can see who voted for what.',
    BINDS,
  ]);
  assert.deepEqual(moreOf(open, took()), [STARTER_OUT, 'Causes named: 2, by 1 person.']);
  const secret = mandateRecord(input({ plan: asRead(planned({ mode: 'secret' })), secret: true, log: LOG, results: { '1': 7, '2': 2 }, allocations: { b1: {}, b2: {}, b3: {} } }));
  assert.equal(saidOf(secret, took())[2], 'Secret vote: ballots carry no name.');
  assert.equal(saidOf(secret, took()).length, 4);
  // How many could vote was not recorded: never today's number.
  assert.equal(saidOf(mandateRecord(input()), took())[1], '3 people voted. How many could was not recorded.');
});

test('who took part, a members vote with recent joiners: the list and the joiners are in the fold', () => {
  const rec = mandateRecord(input({ plan: membersPlan(), log: MEMBERS_LOG, allocations: { [P(1)]: { '1': 16 }, [P(2)]: { '2': 1 } }, voters: VOTERS_3 }));
  assert.equal(saidOf(rec, took()).length, 4);
  assert.match(saidOf(rec, took())[1], /^2 of 3 who could vote voted\.$/);
  // When this device knows how many of them are verified, that is said under who voted.
  const withVerified = tookPartLines(rec, took(), 1).map((m) => say(m));
  assert.equal(withVerified.length, 5);
  assert.equal(withVerified[2], 'Verified: 1 of the 3 people who could vote. People who know them vouched that they are real. The others came in on a member\'s word.');
  const more = moreOf(rec, took());
  assert.match(more[2], /^Who could vote: the 3 people who were members of Kibera Water when the vote started\./);
  assert.equal(more[3], '1 of the people who could vote joined in the 7 days before the vote started.');
});

test('a short issue says how many were needed; members alone are counted once the list is known', () => {
  const rec = mandateRecord(input());
  assert.equal(saidOf(rec, took({ short: true }))[0], '2 of 14 members said the problem matters (3 were needed).');
  assert.equal(saidOf(rec, took({ short: true, log: [{ ...LOG[0], members: 2 }] }))[0], '2 of 2 members said the problem matters (1 was needed).');
  // Not recorded, or a community of one: nothing is said about it.
  assert.equal(took({ short: true, log: LOG }).needed, null);
  assert.equal(took({ short: true, log: [{ ...LOG[0], members: 1 }] }).needed, null);
  const known = took({ memberIds: [AMINA, BEN.toLowerCase()] });
  assert.deepEqual([known.agreed, known.notMembers], [1, 1]);
  assert.equal(saidOf(rec, known)[0], '1 of 14 members said the problem matters.');
  assert.equal(moreOf(rec, known)[1], 'Also said so, but not on the member list now, so not counted: 1.');
  for (const memberIds of [null, []]) assert.deepEqual([took({ memberIds }).agreed, took({ memberIds }).notMembers], [2, 0]);
});

test('who agrees, by country: none with fewer than three people is named', () => {
  assert.deepEqual(agreesByCountry({ KE: 3, TZ: 5, FR: 2, DE: 1, OTHER: 4 }), { named: [['TZ', 5], ['KE', 3]], others: 7 });
  assert.deepEqual(agreesByCountry({ FR: 1, DE: 1 }), { named: [], others: 2 });
  assert.deepEqual(agreesByCountry({}), { named: [], others: 0 });
});

test('agreeing with the result is a plain count', () => {
  assert.equal(say(AGREES(1)), '1 person agrees with the result');
  assert.equal(say(AGREES(3)), '3 people agree with the result');
  assert.equal(say(AGREE_RULE()), 'Agreeing is not a promise.');
});

test('every record sentence reads in French and Swahili, with its numbers', () => {
  const recs = [
    mandateRecord(input()),
    mandateRecord(input({ plan: asRead(planned()), log: LOG, allocations: { a: { '1': 16 }, b: { '3': 4 } } })),
    mandateRecord(input({ plan: asRead(planned({ couldVote: 3 })), log: LOG.slice(0, 3), byItself: true })),
    mandateRecord(input({ results: { '1': 4, '2': 4 } })),
    mandateRecord(input({ results: {}, allocations: {} })),
    mandateRecord(input({ log: [{ ...LOG[3], eligible: undefined }] })),
    mandateRecord(input({ log: [{ ...LOG[3], eligible: undefined }], secret: true })),
    mandateRecord(input({ secret: true })),
    mandateRecord(input({ plan: membersPlan({ recent: 2 }), log: MEMBERS_LOG, allocations: { [P(1)]: { '1': 4 }, [P(2)]: { '1': 4 }, [P(5)]: {}, [P(6)]: {} }, voters: VOTERS_3 })),
    mandateRecord(input({ plan: membersPlan({ mode: 'secret', listed: 5, recent: 2 }), secret: true, log: MEMBERS_LOG, allocations: { b1: {}, b2: {} } })),
    mandateRecord(input({ plan: membersPlan({ mode: 'secret', listed: 5 }), secret: true, log: [], allocations: CAST_10, results: { '1': 4 }, roll: 5, counted: 3, spoiled: 1 })),
  ];
  for (const lang of ['fr', 'sw'] as const) {
    const tl = ((key: string, _en: string, vars?: Record<string, string | number>) => {
      assert.ok(DICTS[lang][key], `${lang} has ${key}`);
      return interpolate(DICTS[lang][key], vars);
    }) as never;
    for (const rec of recs) {
      assert.ok(!/\{\w+\}/.test(quoteText(tl, rec, WORDS, false)));
      const msgs = [
        ...votedLines(rec, WORDS), ...reachLines(rec, WORDS),
        ...TOOK.flatMap((took) => [...tookPartLines(rec, took), ...tookPartMore(rec, took, WORDS)]), AGREES(4), AGREE_RULE(),
        ...dateLines(rec, WORDS), ...endingLines(rec, WORDS), ...auditLines(rec, WORDS),
        methodLine(100), methodLine(null), ...(noWinnerLine(rec, FMT) ? [noWinnerLine(rec, FMT)!] : []),
        ...optionLines(rec).flatMap((l) => [l.hearts, ...(l.people ? [l.people] : [])]),
      ];
      for (const m of msgs) {
        const key = m.count === undefined ? m.key : `${m.key}.other`;
        assert.ok(DICTS[lang][key], `${lang} has ${key}`);
        const text = say(m, lang);
        assert.ok(!/\{\w+\}/.test(text), `${lang} ${m.key} fills every token: ${text}`);
      }
    }
  }
});

// ─── A result that shows by itself, and a count that is not whole (29 Dec 2026) ───


const endingOf = (rec: ReturnType<typeof mandateRecord>) => endingLines(rec, WORDS).map((m) => m.key);

test('a vote nobody ended says it closed at its closing time, on the page and in the line to quote', () => {
  const started = [{ stage: 'vote' as const, at: T0, by: AMINA }];
  const open = mandateRecord(input({ plan: membersPlan(), log: started, voters: VOTERS_3, allocations: { [P(1)]: { '1': 16 } }, byItself: true }));
  assert.deepEqual(endingOf(open), ['pathway.mandate.endedAtClose', 'pathway.mandate.closeKept']);
  const secret = mandateRecord(input({ plan: membersPlan({ mode: 'secret', listed: 12 }), log: started, secret: true, allocations: CAST_10, results: { '1': 4 }, roll: 12, counted: 10, spoiled: 0 }));
  assert.equal(endingOf(secret)[0], 'council.v.endedKept');
  assert.ok(!endingOf(secret).includes('pathway.mandate.endedUnrecorded'));
  assert.ok(quoteText(t, open, WORDS, false).includes(WORDS.fullDay(open.closesAt!)));
  // Somebody ended it, and their app did not record how: that is still what is said.
  const ended = mandateRecord(input({ plan: membersPlan(), log: started, voters: VOTERS_3, allocations: {}, byItself: false }));
  assert.equal(endingOf(ended)[0], 'pathway.mandate.endedUnrecorded');
  // No closing time that is kept: nothing closed by itself.
  assert.equal(mandateRecord(input({ byItself: null })).byItself, false);
});

test('a secret vote counted in part never states more ballots counted than were', () => {
  const rec = mandateRecord(input({ plan: membersPlan({ mode: 'secret', listed: 12 }), log: [], secret: true, allocations: CAST_10, results: { '1': 4, '2': 1 }, roll: 12, counted: 3, spoiled: 2 }));
  assert.equal(rec.voters, 10);
  const said = [
    ...reachLines(rec, WORDS), ...auditLines(rec, WORDS), ...tookPartLines(rec, took()), ...votedLines(rec, WORDS),
  ].map((m) => say(m));
  assert.ok(said.includes('Ballots counted: 3 of 10. The result rests on these alone.'));
  assert.ok(said.includes('Ballots not opened in time: 5.'));
  assert.ok(said.includes('Ballots that could not be read, so they count for nothing: 2.'));
  assert.ok(!said.some((line) => /10 counted/.test(line)), said.join('\n'));
  assert.match(quoteText(t, rec, WORDS, true), /3 of 10 ballots counted/);
  // All counted: nothing to add.
  const whole = mandateRecord(input({ plan: membersPlan({ mode: 'secret', listed: 12 }), log: [], secret: true, allocations: CAST_10, results: { '1': 4 }, roll: 12, counted: 10, spoiled: 0 }));
  assert.ok(!reachLines(whole, WORDS).some((m) => m.key.startsWith('council.v.counted')));
});
