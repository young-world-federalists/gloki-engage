// The mandate's record (PLAN.md 5.2 W1-G): outcome, options, dates, ending, audit, quote.
//   npm run test:pathway
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  auditLines,
  dateLines,
  decidedLines,
  endingLines,
  mandateRecord,
  methodLine,
  noWinnerLine,
  optionLines,
  optionText,
  quoteLine,
  signsOf,
  turnoutLines,
  type MandateRecordInput,
  type RecordWords,
} from './mandateRecord.ts';
import { makeVotePlan, extendClose, type VotePlanRead } from './plan.ts';
import { pathwayFormat } from './progressMessages.ts';
import { voteRules } from './decisions.ts';
import { interpolate, translatePlural } from '../../i18n/plural.ts';
import frMandate from '../../i18n/pathway/fr.mandate.ts';
import swMandate from '../../i18n/pathway/sw.mandate.ts';
import type { Dictionary, Locale } from '../../i18n/types.ts';
import type { Msg, StageLogEntry, VotePlanV1 } from '../../types/pathway.ts';

const AMINA = '0xAaAa000000000000000000000000000000000001';
const BEN = '0xBbBb000000000000000000000000000000000003';
const T0 = '2027-01-04T15:00:00.000Z'; // Mon 4 Jan, 18:00 EAT
const iso = (hours: number) => new Date(Date.parse(T0) + hours * 3600_000).toISOString();
const FMT = pathwayFormat('en', undefined, 'Africa/Nairobi');
const DICTS: Record<Locale, Dictionary> = { en: {}, fr: frMandate, sw: swMandate };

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
  members: 12,
  title: 'Our well is dirty.',
  link: 'https://gloki.example/mandate/c/i',
  fmt: FMT,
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
  assert.deepEqual(decidedLines(rec, WORDS).map((m) => say(m)), [
    'Decided by 3 voters in Kibera Water, a community of 12.',
    'How many members could vote was not recorded when the vote ended.',
    'Not binding: it says what the voters want done.',
  ]);
  assert.deepEqual(dateLines(rec, WORDS).map((m) => say(m)), ['Dates not recorded.']);
  assert.deepEqual(endingLines(rec, WORDS).map((m) => say(m)), ['How the vote ended was not recorded.']);
  assert.deepEqual(auditLines(rec, WORDS).map((m) => say(m)), [
    'Whether every ballot came from a verified member was not recorded when the vote ended.',
  ]);
  assert.equal(say(quoteLine(rec, WORDS)), 'To quote this mandate: Kibera Water, “Our well is dirty”, decided by 3 voters. https://gloki.example/mandate/c/i');
});

test('a planned open vote: the ballot\'s hearts only, the recorded counts, dates and ending', () => {
  const plan = planned();
  // Ballot c gave a heart to "Buy filters", which was not on the ballot: not counted.
  const rec = mandateRecord(input({ plan: asRead(plan), log: LOG, allocations: { a: { '1': 16 }, b: { '1': 1, '2': 4 }, c: { '3': 9 } } }));
  assert.equal(rec.outcome, 'winner');
  assert.deepEqual(rec.options.map((o) => [o.id, o.hearts, o.people]), [['1', 5, 2], ['2', 2, 1]]);
  assert.equal(rec.offBallotBallots, 1);
  assert.deepEqual(decidedLines(rec, WORDS).map((m) => say(m)), [
    'Decided by 3 of the 9 members who could vote in Kibera Water, a community of 12.',
    'Not binding: it says what the voters want done.',
  ]);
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
  assert.equal(say(quoteLine(rec, WORDS)), 'To quote this mandate: Kibera Water, “Our well is dirty”, decided Sat 9 Jan by 3 of 9. https://gloki.example/mandate/c/i');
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
  assert.deepEqual(turnoutLines(rec).map((m) => say(m)), ['3 people voted.', 'How many members could vote was not recorded when the vote ended.']);
});

test('nobody voted; people voted and gave no heart', () => {
  const empty = mandateRecord(input({ results: {}, allocations: {} }));
  assert.equal(empty.outcome, 'empty');
  assert.equal(say(noWinnerLine(empty, FMT)!), 'Nobody voted, so there is no result.');
  assert.deepEqual(auditLines(empty, WORDS), []);
  const none = mandateRecord(input({ results: {}, allocations: { a: {} } }));
  assert.equal(none.outcome, 'none');
  assert.equal(say(noWinnerLine(none, FMT)!), 'No solution won, so there is no mandate.');
  const withLog = mandateRecord(input({ results: { '1': 1, '2': 1 }, log: LOG }));
  assert.deepEqual(turnoutLines(withLog).map((m) => say(m)), ['3 of the 9 members who could vote voted.']);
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
  assert.deepEqual(signsOf(null), []);
});

test('without the community\'s size, the line leaves it out', () => {
  const rec = mandateRecord(input({ log: LOG }));
  assert.equal(say(decidedLines(rec, { ...WORDS, members: null })[0]), 'Decided by 3 of the 9 members who could vote in Kibera Water.');
});

test('every record sentence reads in French and Swahili, with its numbers', () => {
  const recs = [
    mandateRecord(input()),
    mandateRecord(input({ plan: asRead(planned()), log: LOG, allocations: { a: { '1': 16 }, b: { '3': 4 } } })),
    mandateRecord(input({ results: { '1': 4, '2': 4 } })),
    mandateRecord(input({ results: {}, allocations: {} })),
  ];
  for (const lang of ['fr', 'sw'] as const) {
    for (const rec of recs) {
      const msgs = [
        ...decidedLines(rec, WORDS), ...decidedLines(rec, { ...WORDS, members: null }), ...turnoutLines(rec),
        ...dateLines(rec, WORDS), ...endingLines(rec, WORDS), ...auditLines(rec, WORDS), quoteLine(rec, WORDS),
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
