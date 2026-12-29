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
  PLAN_UNRECORDED_MS,
  parseVotePlan,
  planOnRecord,
  plannedMode,
  plannedSecret,
  plannedUntil,
  resultDueAt,
  resultIsOut,
  countDueBy,
  countingUntil,
  shownStage,
  stageLogValue,
  stagePlanFor,
  stagePlanValue,
  votePlanFor,
  votePlanValue,
  withBallot,
  withLogEntry,
  withSecretClose,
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

test('a vote of verified members says how many could vote when it started, through every later write', () => {
  const plan = made({ couldVote: 3 });
  assert.equal(plan.couldVote, 3);
  assert.deepEqual(parseVotePlan(votePlanValue(plan)), { kind: 'plan', plan });
  const later = extendClose(plan, { at: iso(2), by: AMINA, closesAt: iso(200) });
  assert.ok(later.ok && later.plan.v === 1);
  assert.equal(JSON.parse(votePlanValue(later.plan)).couldVote, 3);
  // Not known: left out. A damaged count costs the count, never the vote. A members vote has its own.
  assert.equal('couldVote' in made(), false);
  const damaged = parseVotePlan(JSON.stringify({ ...plan, couldVote: 'three' }));
  assert.deepEqual(damaged, { kind: 'plan', plan: made() });
  const members = makeVotePlan({ mode: 'open', rules: voteRules('A'), closesAt: iso(120), setAt: T0, setBy: AMINA, ballot: BALLOT, who: 'members', listed: 5, couldVote: 3 });
  assert.ok(members.ok);
  assert.equal('couldVote' in members.plan, false);
});

// An hour after the plans below were written.
const SOON_AFTER = Date.parse(iso(1));

test('a vote plan counts only while the issue is in Vote or Mandate', () => {
  const props = { [VOTE_PLAN_PROPERTY]: votePlanValue(made()) };
  const steps: Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
  assert.deepEqual(steps.map((s) => votePlanFor(props, s, SOON_AFTER).kind), ['none', 'none', 'none', 'plan', 'plan']);
  assert.equal(votePlanFor(props, null, SOON_AFTER).kind, 'none');
  assert.equal(votePlanFor({}, 'vote', SOON_AFTER).kind, 'none');
  assert.equal(votePlanFor({ [VOTE_PLAN_PROPERTY]: '[]' }, 'vote', SOON_AFTER).kind, 'unreadable');
});

test('an open plan counts for the move it was written for; a stale one stops counting', () => {
  const secret = made({ mode: 'secret' });
  const plan = { [VOTE_PLAN_PROPERTY]: votePlanValue(secret) };
  const openPlan = { [VOTE_PLAN_PROPERTY]: votePlanValue(made()) };
  const later = Date.parse(T0) + PLAN_UNRECORDED_MS;
  const log = (stage: Step, at: string) => ({ [STAGE_LOG_PROPERTY]: stageLogValue([{ stage, at, by: AMINA }]) });

  // Written, and the move not on record yet: it counts (the move and its record follow).
  assert.equal(planOnRecord(secret, plan), false);
  assert.equal(votePlanFor(plan, 'vote', SOON_AFTER).kind, 'plan');
  assert.equal(votePlanFor(openPlan, 'vote', SOON_AFTER).kind, 'plan');
  assert.equal(plannedSecret(plan, SOON_AFTER), true);
  // The move failed and an older app moved the issue on: a day later an open plan blocks nothing.
  assert.equal(votePlanFor(openPlan, 'vote', later).kind, 'none');
  // A move to Solutions logged before the plan says nothing about the plan.
  assert.equal(votePlanFor({ ...openPlan, ...log('proposals', iso(-5)) }, 'vote', later).kind, 'none');
  assert.equal(votePlanFor({ ...openPlan, ...log('vote', iso(-1)) }, 'vote', later).kind, 'none');
  // Time never turns a secret plan into an open vote (a late set-up, a device clock a day ahead):
  // it keeps counting, and an author finishes the set-up.
  for (const when of [later, later + 25 * 3600 * 1000, later * 2]) {
    assert.equal(votePlanFor(plan, 'vote', when).kind, 'plan');
    assert.equal(plannedSecret(plan, when), true);
  }

  // On record: the move to Vote logged at or after the plan (a record saved again keeps its time),
  // the end of the vote logged, the ballot checked after the move, a moved close, a linked ballot.
  for (const props of [
    { ...plan, ...log('vote', T0) },
    { ...plan, ...log('vote', iso(0.01)) },
    { ...plan, ...log('mandate', iso(48)) },
    { ...plan, secret_ballot: '0xBallot' },
    { [VOTE_PLAN_PROPERTY]: votePlanValue({ ...secret, ballotAt: iso(0.01) }) },
  ]) {
    assert.equal(votePlanFor(props, 'vote', later + 1000).kind, 'plan', JSON.stringify(props));
    assert.equal(plannedSecret(props, later + 1000), true);
  }
  const open = made();
  const moved = extendClose(open, { at: iso(2), by: BEN, closesAt: iso(130) });
  assert.equal(moved.ok, true);
  assert.equal(planOnRecord((moved as { plan: VotePlanV1 }).plan, {}), true);

  // A value this app cannot read in full but that names "secret" still counts as secret.
  assert.equal(plannedSecret({ [VOTE_PLAN_PROPERTY]: JSON.stringify({ v: 2, mode: 'secret' }) }, later), true);
  assert.equal(plannedSecret({ [VOTE_PLAN_PROPERTY]: votePlanValue(open) }, SOON_AFTER), false);
  assert.equal(plannedSecret({}, SOON_AFTER), false);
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
  assert.equal((votePlanFor(both, 'vote', SOON_AFTER) as { plan: VotePlanV1 }).plan.closesAt, iso(120));
});

// ─── stage_log ─────────────────────────────────────────────────────────────

test('the member count recorded when an issue left Problem round-trips, and a log without it still reads', () => {
  const log = withLogEntry([], { stage: 'discussion', at: iso(0), by: AMINA, members: 14 });
  assert.deepEqual(parseStageLog(stageLogValue(log)), [{ stage: 'discussion', at: iso(0), by: AMINA, members: 14 }]);
  const before = parseStageLog(JSON.stringify([{ stage: 'discussion', at: iso(0), by: AMINA }]));
  assert.deepEqual(before, [{ stage: 'discussion', at: iso(0), by: AMINA }]);
  assert.equal('members' in before[0], false);
  assert.throws(() => withLogEntry([], { stage: 'discussion', at: iso(0), by: AMINA, members: -1 }));
});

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

test('a secret plan\'s closing time can be chosen again before its ballot is set up, either way', () => {
  const plan = made({ mode: 'secret' });
  const later = withSecretClose(plan, iso(240));
  assert.equal(later.ok, true);
  assert.equal(later.ok && closingTime(later.plan), iso(240));
  const earlier = withSecretClose(plan, iso(30));
  assert.equal(earlier.ok && earlier.plan.closesAt, iso(30));
  assert.deepEqual(earlier.ok && earlier.plan.changes, []);
  assert.deepEqual(withSecretClose(made(), iso(240)), { ok: false, why: 'notSecret' });
  assert.deepEqual(withSecretClose(plan, 'next week'), { ok: false, why: 'notATime' });
});

// ─── A result that shows by itself (27 Dec 2026) ─────────────────────────

test('a list knows until when a closed secret vote may still be being counted, and says it of no other vote', () => {
  const secret = { [VOTE_PLAN_PROPERTY]: votePlanValue(made({ mode: 'secret' })), secret_ballot: '{"contract":"0x"}' };
  const log = { [STAGE_LOG_PROPERTY]: stageLogValue([{ stage: 'vote', at: T0, by: AMINA }]) };
  const open = { ...log, [VOTE_PLAN_PROPERTY]: votePlanValue(made()) };
  const justAfter = Date.parse(iso(120)) + 60_000;
  assert.equal(countDueBy(secret, 'mandate', justAfter), iso(145));
  // "Being counted" is for the first ten minutes after the close.
  assert.equal(countingUntil(iso(145)), new Date(Date.parse(iso(120)) + 10 * 60_000).toISOString());
  assert.equal(countDueBy(secret, 'vote', justAfter), null);
  assert.equal(countDueBy(secret, 'mandate', Date.parse(iso(145))), null);
  assert.equal(countDueBy(open, 'mandate', justAfter), null);
  assert.equal(countDueBy({}, 'mandate', justAfter), null);
});

test('a vote that closes at a kept time shows its Result once that time has passed, with nobody publishing it', () => {
  const log = { [STAGE_LOG_PROPERTY]: stageLogValue([{ stage: 'vote', at: T0, by: AMINA }]) };
  const fixed = { ...log, [VOTE_PLAN_PROPERTY]: votePlanValue(made()) };
  const unset: Record<string, string> = { ...log, [VOTE_PLAN_PROPERTY]: votePlanValue(made({ mode: 'secret' })) };
  const secret = { ...unset, secret_ballot: '{"contract":"0x"}' };
  const advisory = { ...log, [VOTE_PLAN_PROPERTY]: votePlanValue(made({ rules: voteRules('C') })) };
  const before = Date.parse(iso(119));
  const after = Date.parse(iso(120));
  for (const props of [fixed, secret]) {
    assert.equal(resultIsOut(props, 'vote', before), false);
    assert.equal(shownStage('vote', props, before), 'vote');
    assert.equal(resultDueAt(props, 'vote', before), iso(120));
    assert.equal(resultIsOut(props, 'vote', after), true);
    assert.equal(shownStage('vote', props, after), 'mandate');
    // Any other step shows as it is.
    for (const step of ['problem', 'discussion', 'proposals', 'mandate'] as const) assert.equal(shownStage(step, props, after), step);
  }
  // A planned close, no plan, or a plan this app cannot read: a mover still ends the vote. A secret vote whose
  // set-up was never finished has no result either: its authors still have it on the Vote step.
  for (const props of [advisory, unset, { ...unset, secret_ballot: ' ' }, {}, { [VOTE_PLAN_PROPERTY]: '{not json' }] as Record<string, string>[]) {
    assert.equal(resultIsOut(props, 'vote', after + 1e9), false);
    assert.equal(resultDueAt(props, 'vote', after), null);
    assert.equal(shownStage('vote', props, after + 1e9), 'vote');
  }
  // A closing time moved later holds the Result back until the new time.
  const moved = extendClose(made(), { at: iso(2), by: BEN, closesAt: iso(130) });
  assert.equal(moved.ok, true);
  const later = { ...log, [VOTE_PLAN_PROPERTY]: votePlanValue((moved as { plan: VotePlanV1 }).plan) };
  assert.equal(resultIsOut(later, 'vote', after), false);
  assert.equal(resultDueAt(later, 'vote', after), iso(130));
  assert.equal(resultIsOut(later, 'vote', Date.parse(iso(130))), true);
});
