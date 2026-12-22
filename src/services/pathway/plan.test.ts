import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STAGE_LOG_PROPERTY,
  STAGE_PLAN_PROPERTY,
  VOTE_PLAN_PROPERTY,
  asOpenVote,
  closingTime,
  extendClose,
  hasClosed,
  lastChange,
  logEntryFor,
  makeStagePlan,
  makeVotePlan,
  parseStageLog,
  parseStagePlan,
  parseVotePlan,
  plannedMode,
  plannedUntil,
  stageLogValue,
  stagePlanFor,
  stagePlanValue,
  votePlanFor,
  votePlanValue,
  withBallot,
  withLogEntry,
} from './plan.ts';
import { voteRules } from './decisions.ts';
import type { Step, VotePlanV1 } from '../../types/pathway';

const AMINA = '0xAaAa000000000000000000000000000000000001';
const BEN = '0xBbBb000000000000000000000000000000000003';
const T0 = '2027-01-04T15:00:00.000Z';
const iso = (hoursAfterT0: number) => new Date(Date.parse(T0) + hoursAfterT0 * 3600_000).toISOString();
const BALLOT = { ballot: ['1', '3'], leftOff: [{ id: '2', why: 'noBacker' as const }] };

function made(over: Partial<Parameters<typeof makeVotePlan>[0]> = {}): VotePlanV1 {
  const r = makeVotePlan({ mode: 'open', rules: voteRules('A'), closesAt: iso(120), setAt: T0, setBy: AMINA, ballot: BALLOT, ...over });
  assert.equal(r.ok, true);
  return (r as { plan: VotePlanV1 }).plan;
}

// ─── vote_plan ─────────────────────────────────────────────────────────────

test('a plan written is read back the same', () => {
  const plan = made();
  assert.deepEqual(parseVotePlan(votePlanValue(plan)), { kind: 'plan', plan });
  assert.deepEqual(plan.changes, []);
  assert.deepEqual(plan.rules, { needsBacker: true, close: 'fixed', resultsAfterVoting: true });
});

test('no value is no plan; a damaged or later value cannot be read', () => {
  assert.deepEqual(parseVotePlan(undefined), { kind: 'none' });
  assert.deepEqual(parseVotePlan(''), { kind: 'none' });
  assert.deepEqual(parseVotePlan('{not json'), { kind: 'unreadable' });
  const good = JSON.parse(votePlanValue(made()));
  for (const broken of [
    { ...good, v: 2 },
    { ...good, mode: 'hidden' },
    { ...good, closesAt: 'Friday' },
    { ...good, closesAt: null }, // a fixed close needs its time
    { ...good, rules: { ...good.rules, close: 'soon' } },
    { ...good, ballot: ['1', '1'] },
    { ...good, ballot: [1, 3] },
    { ...good, leftOff: [{ id: '1', why: 'noBacker' }] }, // on and off at once
    { ...good, leftOff: [{ id: '2', why: 'unloved' }] },
    { ...good, changes: [{ at: T0, by: AMINA }] },
    { ...good, setBy: '' },
  ]) {
    assert.deepEqual(parseVotePlan(JSON.stringify(broken)), { kind: 'unreadable' }, JSON.stringify(broken));
  }
});

test('a plan holds nothing about members: other fields are dropped when read and never written', () => {
  const withMembers = { ...JSON.parse(votePlanValue(made())), roll: [BEN], members: [AMINA, BEN], eligible: 12 };
  const read = parseVotePlan(JSON.stringify(withMembers));
  assert.equal(read.kind, 'plan');
  const plan = (read as { plan: VotePlanV1 }).plan;
  assert.deepEqual(Object.keys(plan).sort(), ['ballot', 'changes', 'closesAt', 'leftOff', 'mode', 'rules', 'setAt', 'setBy', 'v']);
  const written = JSON.parse(votePlanValue({ ...plan, roll: [BEN] } as VotePlanV1));
  assert.equal('roll' in written, false);
  assert.throws(() => votePlanValue({ ...plan, ballot: 'all' } as unknown as VotePlanV1));
});

test('a vote plan counts only while the issue is in Vote or Mandate', () => {
  const props = { [VOTE_PLAN_PROPERTY]: votePlanValue(made()) };
  const steps: Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
  assert.deepEqual(steps.map((s) => votePlanFor(props, s).kind), ['none', 'none', 'none', 'plan', 'plan']);
  assert.equal(votePlanFor(props, null).kind, 'none');
  assert.equal(votePlanFor({}, 'vote').kind, 'none');
  assert.equal(votePlanFor({ [VOTE_PLAN_PROPERTY]: '[]' }, 'vote').kind, 'unreadable');
});

test('makeVotePlan refuses an empty ballot, a missing or too soon fixed close', () => {
  const base = { mode: 'open' as const, rules: voteRules('A'), closesAt: iso(120), setAt: T0, setBy: AMINA, ballot: BALLOT };
  assert.deepEqual(makeVotePlan({ ...base, ballot: { ballot: [], leftOff: BALLOT.leftOff } }), { ok: false, why: 'emptyBallot' });
  assert.deepEqual(makeVotePlan({ ...base, closesAt: null }), { ok: false, why: 'noClose' });
  assert.deepEqual(makeVotePlan({ ...base, closesAt: iso(23.9) }), { ok: false, why: 'tooSoon' });
  assert.equal(makeVotePlan({ ...base, closesAt: iso(24) }).ok, true);
  // Advisory (letter C): a planned close is optional, and must be after the start.
  assert.equal(makeVotePlan({ ...base, rules: voteRules('C'), closesAt: null }).ok, true);
  assert.deepEqual(makeVotePlan({ ...base, rules: voteRules('C'), closesAt: iso(-1) }), { ok: false, why: 'closeBeforeStart' });
  // Every letter makes a plan that reads back.
  for (const letter of ['A', 'B', 'C'] as const) {
    const plan = made({ rules: voteRules(letter) });
    assert.equal(parseVotePlan(votePlanValue(plan)).kind, 'plan');
  }
});

test('closing time moves later only, each change appended and the first time kept', () => {
  let plan = made();
  const first = extendClose(plan, { at: iso(10), by: AMINA, closesAt: iso(144) });
  assert.equal(first.ok, true);
  plan = (first as { plan: VotePlanV1 }).plan;
  assert.equal(plan.closesAt, iso(120));
  assert.equal(closingTime(plan), iso(144));
  assert.deepEqual(lastChange(plan), { at: iso(10), by: AMINA, closesAt: iso(144) });
  const second = extendClose(plan, { at: iso(130), by: BEN, closesAt: iso(168) });
  assert.equal(second.ok, true);
  plan = (second as { plan: VotePlanV1 }).plan;
  assert.equal(plan.changes.length, 2);
  assert.equal(closingTime(plan), iso(168));
  assert.deepEqual(parseVotePlan(votePlanValue(plan)), { kind: 'plan', plan });

  assert.deepEqual(extendClose(plan, { at: iso(131), by: AMINA, closesAt: iso(150) }), { ok: false, why: 'notLater' });
  assert.deepEqual(extendClose(plan, { at: iso(131), by: AMINA, closesAt: iso(168) }), { ok: false, why: 'notLater' });
  assert.deepEqual(extendClose(plan, { at: iso(170), by: AMINA, closesAt: iso(200) }), { ok: false, why: 'closed' });
  assert.deepEqual(extendClose(made({ rules: voteRules('C') }), { at: iso(1), by: AMINA, closesAt: iso(200) }), { ok: false, why: 'notFixed' });
  assert.deepEqual(extendClose(made({ mode: 'secret' }), { at: iso(1), by: AMINA, closesAt: iso(200) }), { ok: false, why: 'secret' });
});

test('changes that do not hold are not read: an earlier time, a reopened vote', () => {
  const plan: VotePlanV1 = {
    ...made(),
    changes: [
      { at: iso(1), by: AMINA, closesAt: iso(48) }, // earlier: ignored
      { at: iso(130), by: AMINA, closesAt: iso(200) }, // after the close at 120: ignored
      { at: iso(2), by: AMINA, closesAt: iso(150) }, // later, before the close: holds
    ],
  };
  assert.equal(closingTime(plan), iso(150));
  assert.deepEqual(lastChange(plan), { at: iso(2), by: AMINA, closesAt: iso(150) });
  assert.equal(hasClosed(plan, Date.parse(iso(149))), false);
  assert.equal(hasClosed(plan, Date.parse(iso(150))), true);
  // A secret vote's time never moves.
  assert.equal(closingTime({ ...plan, mode: 'secret' }), iso(120));
  assert.equal(hasClosed(made({ rules: voteRules('C'), closesAt: null }), Date.parse(iso(9999))), false);
});

test('the ballot is computed again once after the move, and a secret plan can become open', () => {
  const plan = made({ mode: 'secret' });
  const again = withBallot(plan, { ballot: ['1', '2', '3'], leftOff: [] }, iso(0.1));
  assert.equal(again.ok, true);
  const rewritten = (again as { plan: VotePlanV1 }).plan;
  assert.deepEqual([rewritten.ballot, rewritten.leftOff, rewritten.ballotAt], [['1', '2', '3'], [], iso(0.1)]);
  assert.deepEqual(withBallot(rewritten, BALLOT, iso(0.2)), { ok: false, why: 'alreadyRewritten' });
  assert.equal(asOpenVote(rewritten).mode, 'open');
  assert.equal(asOpenVote(rewritten).ballotAt, iso(0.1));
});

test('plannedMode reads the mode alone, for the open-ballot guard', () => {
  assert.equal(plannedMode(votePlanValue(made({ mode: 'secret' }))), 'secret');
  assert.equal(plannedMode(votePlanValue(made())), 'open');
  assert.equal(plannedMode(JSON.stringify({ v: 2, mode: 'secret', other: true })), 'secret');
  assert.equal(plannedMode('nonsense'), null);
  assert.equal(plannedMode(undefined), null);
});

// ─── stage_plan ────────────────────────────────────────────────────────────

test('a planned date counts only while its step is the issue step', () => {
  const props = { [STAGE_PLAN_PROPERTY]: stagePlanValue(makeStagePlan('discussion', iso(120))) };
  assert.equal(plannedUntil(props, 'discussion'), iso(120));
  assert.equal(plannedUntil(props, 'proposals'), null);
  assert.equal(stagePlanFor(props, 'vote'), null);
  assert.equal(plannedUntil({ [STAGE_PLAN_PROPERTY]: stagePlanValue(makeStagePlan('proposals', null)) }, 'proposals'), null);
  // Only Causes and Solutions take a planned date: the vote has its own plan.
  assert.throws(() => makeStagePlan('vote', iso(1)));
  assert.equal(parseStagePlan(JSON.stringify({ v: 1, stage: 'vote', until: iso(1) })), null);
  assert.equal(parseStagePlan('garbage'), null);
  // A planned date never touches the vote plan.
  const both = { ...props, [VOTE_PLAN_PROPERTY]: votePlanValue(made()) };
  assert.equal((votePlanFor(both, 'vote') as { plan: VotePlanV1 }).plan.closesAt, iso(120));
});

// ─── stage_log ─────────────────────────────────────────────────────────────

test('the stage log appends, keeps counts, and leaves out what it cannot read', () => {
  let log = withLogEntry([], { stage: 'discussion', at: iso(0), by: AMINA });
  log = withLogEntry(log, { stage: 'vote', at: iso(5), by: AMINA });
  log = withLogEntry(log, { stage: 'mandate', at: iso(125), by: BEN, eligible: 12, voters: 9, nonVerifiedBallots: 0, offBallotBallots: 1, ended: 'atClose' });
  const read = parseStageLog(stageLogValue(log));
  assert.deepEqual(read, log);
  assert.deepEqual(logEntryFor(read, 'mandate')?.ended, 'atClose');
  assert.equal(logEntryFor(read, 'proposals'), null);
  const damaged = JSON.stringify([...log, { stage: 'vote', at: 'yesterday', by: AMINA }, { stage: 'mandate', at: iso(1), by: BEN, voters: -1 }, { stage: 'vote', at: iso(1), by: BEN, names: [AMINA] }]);
  const kept = parseStageLog(damaged);
  assert.equal(kept.length, 4);
  assert.deepEqual(kept[3], { stage: 'vote', at: iso(1), by: BEN });
  assert.deepEqual(parseStageLog('not json'), []);
  assert.deepEqual(parseStageLog(JSON.stringify({ stage: 'vote' })), []);
  assert.throws(() => withLogEntry(log, { stage: 'vote', at: 'now', by: AMINA }));
  assert.equal(STAGE_LOG_PROPERTY, 'stage_log');
});
