// Who may vote (council plan, December 2026, decision 1): every row of its table, the frozen list,
// the plan of a members vote, its tally and the counts its end is recorded with.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endCounts, isAmong, recentAmong, sinceMembersVote, votersOf, whoAtStart, whoOf } from './voters.ts';
import {
  PLAN_UNRECORDED_MS, VOTE_PLAN_PROPERTY, asOpenVote, closingTime, extendClose, makeVotePlan, parseStageLog, parseVotePlan, plannedMode, plannedSecret,
  stageLogValue, votePlanFor, votePlanValue, withBallot, withLogEntry, type VotePlanRead,
} from './plan.ts';
import { ballotsOf, tallyOnBallot, votersAmong, type Allocations } from './ballotRule.ts';
import { MEMBERS_VOTE_FROM, voteRules } from './decisions.ts';
import { votePlanOf } from './planBefore.fixture.ts';
import type { VotePlan } from '../../types/pathway';

const AMINA = '0xAaAa000000000000000000000000000000000001';
const BEN = '0xBbBb000000000000000000000000000000000003';
const CHLOE = '0xCcCc000000000000000000000000000000000002';
const LATE = '0xDdDd000000000000000000000000000000000004';
const FROM = '2027-01-01T00:00:00Z';
const T0 = '2027-01-04T15:00:00.000Z';
const iso = (hours: number) => new Date(Date.parse(T0) + hours * 3600_000).toISOString();
const start = { rules: voteRules('A'), closesAt: iso(120), setAt: T0, setBy: AMINA, ballot: { ballot: ['1', '2'], leftOff: [] } };

function made(over: Partial<Parameters<typeof makeVotePlan>[0]> = {}): VotePlan {
  const r = makeVotePlan({ ...start, mode: 'open', who: 'members', listed: 3, recent: 1, ...over });
  assert.equal(r.ok, true);
  return (r as Extract<typeof r, { ok: true }>).plan;
}
const asRead = (plan: VotePlan): VotePlanRead => ({ kind: 'plan', plan });
const nobody = { isVerified: () => false, trustKnown: () => false };

// ─── The rule ──────────────────────────────────────────────────────────────

test('the rule a vote started now would get: every row of the table', () => {
  const rule = (membersOnly: boolean | null, issueCreatedAt: string | null, demo = false) => whoAtStart({ demo, membersOnly, issueCreatedAt, from: FROM });
  assert.equal(rule(false, iso(0)), 'verified'); // an open community
  assert.equal(rule(true, iso(0)), 'members'); // members only, an issue from after
  assert.equal(rule(true, '2027-01-01T00:00:00.000Z'), 'members'); // at that very moment
  assert.equal(rule(true, '2026-12-31T23:59:59.000Z'), 'verified'); // from before
  assert.equal(rule(true, null), 'verified'); // creation time unknown
  assert.equal(rule(true, 'soon'), 'verified');
  assert.equal(rule(null, iso(0)), null); // the community's kind could not be read
  assert.equal(rule(null, null), null);
  assert.equal(rule(true, iso(0), true), 'verified'); // the demo layer
  assert.equal(rule(null, null, true), 'verified');
  assert.equal(sinceMembersVote('2026-12-24T10:00:00.000Z'), false); // the constant itself: nothing from before it
});

test('the rule a plan records: a v: 1 plan and no plan are verified for good', () => {
  assert.equal(whoOf({ kind: 'none' }), 'verified');
  assert.equal(whoOf(asRead(made({ who: undefined, listed: undefined, recent: undefined }))), 'verified');
  assert.equal(whoOf(asRead(made())), 'members');
  assert.equal(whoOf({ kind: 'unreadable' }), null);
});

// ─── The list ──────────────────────────────────────────────────────────────

test('a members vote: the first `listed` members, never more, and nobody when this copy is behind', () => {
  const of = (listed: number | null, members: string[] | null) => votersOf({ who: 'members', listed, members, ...nobody });
  assert.deepEqual(of(3, [AMINA, BEN, CHLOE]), [AMINA, BEN, CHLOE]);
  assert.deepEqual(of(3, [AMINA, BEN, CHLOE, LATE]), [AMINA, BEN, CHLOE]);
  assert.deepEqual(of(2, [CHLOE, AMINA, BEN]), [CHLOE, AMINA]); // the community's order, never sorted
  assert.equal(of(3, [AMINA, BEN]), null);
  assert.equal(of(null, [AMINA, BEN]), null);
  assert.equal(of(3, null), null);
});

test('a verified vote: the verified members, once every answer is in', () => {
  const of = (members: string[] | null, known: string[]) =>
    votersOf({ who: 'verified', listed: null, members, isVerified: (a) => a === AMINA || a === LATE, trustKnown: (a) => known.includes(a) });
  assert.deepEqual(of([AMINA, BEN, LATE], [AMINA, BEN, LATE]), [AMINA, LATE]);
  assert.equal(of([AMINA, BEN, LATE], [AMINA, BEN]), null);
  assert.equal(of(null, []), null);
  assert.deepEqual(of([], []), []);
});

test('ids compare in any letter case', () => {
  assert.equal(isAmong([AMINA], AMINA.toLowerCase()), true);
  assert.equal(isAmong([AMINA], BEN), false);
  assert.equal(isAmong(null, AMINA), false);
  assert.equal(isAmong([AMINA], ''), false);
});

test('recent joiners: the 7 days before the start, or nothing when a join time is missing', () => {
  const now = Date.parse(T0);
  const day = 86_400_000;
  const times = [{ agent: AMINA.toLowerCase(), at: now - 30 * day }, { agent: BEN, at: now - 7 * day + 1000 }, { agent: CHLOE, at: now - 60_000 }, { agent: LATE, at: now }];
  assert.equal(recentAmong([AMINA, BEN, CHLOE], times, now), 2);
  assert.equal(recentAmong([AMINA], times, now), 0);
  assert.equal(recentAmong([AMINA, BEN, CHLOE], times.slice(0, 2), now), null);
  assert.equal(recentAmong([AMINA], [{ agent: AMINA, at: Number.NaN }], now), null);
});

// ─── The plan, version 2 ───────────────────────────────────────────────────

test('a members plan is read back the same, and an older app cannot read it', () => {
  for (const plan of [made(), made({ recent: undefined }), made({ recent: 0 }), made({ mode: 'secret' })]) {
    const raw = votePlanValue(plan);
    assert.deepEqual(parseVotePlan(raw), { kind: 'plan', plan });
    assert.equal(JSON.parse(raw).v, 2);
    assert.equal(JSON.parse(raw).who, 'members');
    assert.equal(votePlanOf(JSON.parse(raw)), null);
  }
  const verified = made({ who: undefined, listed: undefined, recent: undefined });
  assert.deepEqual(votePlanOf(JSON.parse(votePlanValue(verified))), verified);
  assert.equal('recent' in made({ recent: undefined }), false);
  const extra = parseVotePlan(JSON.stringify({ ...made(), members: [AMINA], roll: [BEN] }));
  assert.deepEqual(extra, { kind: 'plan', plan: made() }); // names no member, whatever a value carries
});

test('a members plan that does not say its list right cannot be read', () => {
  const good = JSON.parse(votePlanValue(made()));
  for (const broken of [
    { ...good, who: 'verified' }, { ...good, who: undefined }, { ...good, listed: undefined }, { ...good, listed: 0 }, { ...good, listed: -1 },
    { ...good, listed: 2.5 }, { ...good, listed: '3' }, { ...good, listed: 100_001 }, { ...good, recent: 4 }, { ...good, recent: -1 },
    { ...good, recent: null }, { ...good, v: 3 },
  ]) {
    assert.deepEqual(parseVotePlan(JSON.stringify(broken)), { kind: 'unreadable' }, JSON.stringify(broken));
  }
  assert.throws(() => makeVotePlan({ ...start, mode: 'open', who: 'members' }));
  assert.throws(() => makeVotePlan({ ...start, mode: 'open', who: 'members', listed: 0 }));
});

test('a later ballot, a later close and an open vote keep who may vote', () => {
  const list = { v: 2, who: 'members', listed: 3, recent: 1 };
  const of = (p: VotePlan) => ({ v: p.v, who: 'who' in p ? p.who : null, listed: 'listed' in p ? p.listed : null, recent: 'recent' in p ? p.recent : null });
  const again = withBallot(made(), { ballot: ['1'], leftOff: [] }, iso(1));
  assert.equal(again.ok, true);
  const moved = extendClose((again as Extract<typeof again, { ok: true }>).plan, { at: iso(2), by: BEN, closesAt: iso(200) });
  assert.equal(moved.ok, true);
  const plan = (moved as Extract<typeof moved, { ok: true }>).plan;
  assert.deepEqual(of(plan), list);
  assert.equal(closingTime(plan), iso(200));
  assert.deepEqual(parseVotePlan(votePlanValue(plan)), { kind: 'plan', plan });
  assert.deepEqual(of(asOpenVote(made({ mode: 'secret' }))), list);
});

test('a members plan never goes stale: no plan would mean verified members only', () => {
  const late = Date.parse(T0) + PLAN_UNRECORDED_MS + 3600_000; // 25 hours, no log entry
  const members = { [VOTE_PLAN_PROPERTY]: votePlanValue(made()) };
  const verified = { [VOTE_PLAN_PROPERTY]: votePlanValue(made({ who: undefined, listed: undefined, recent: undefined })) };
  assert.equal(votePlanFor(members, 'vote', late).kind, 'plan');
  assert.equal(whoOf(votePlanFor(members, 'vote', late)), 'members');
  assert.equal(votePlanFor(verified, 'vote', late).kind, 'none');
  assert.equal(votePlanFor(members, 'proposals', late).kind, 'none');
  assert.equal(plannedMode(members[VOTE_PLAN_PROPERTY]), 'open');
  assert.equal(plannedSecret({ [VOTE_PLAN_PROPERTY]: votePlanValue(made({ mode: 'secret' })) }, late), true);
});

// ─── The tally and the record of the end ───────────────────────────────────

const BALLOTS: Allocations = { [AMINA.toLowerCase()]: { '1': 16 }, [BEN]: { '1': 1, '9': 4 }, [LATE]: { '2': 100, '9': 1 } };
const LIST = [AMINA, BEN, CHLOE];

test('with the list, a ballot from anyone else adds nothing and is counted as such', () => {
  assert.deepEqual(tallyOnBallot(BALLOTS, ['1', '2'], LIST), { totals: { '1': 5 }, offBallotBallots: 1, notOnListBallots: 1 });
  assert.deepEqual(tallyOnBallot(BALLOTS, ['1', '2']), { totals: { '1': 5, '2': 10 }, offBallotBallots: 2, notOnListBallots: 0 });
  assert.deepEqual(Object.keys(ballotsOf(BALLOTS, LIST)), [AMINA.toLowerCase(), BEN]);
  assert.equal(votersAmong(BALLOTS, LIST), 2);
});

test('the end of a members vote: its list, its voters, the ballots from others, nothing about verification', () => {
  const counts = endCounts({ read: asRead(made()), ids: LIST, allocations: BALLOTS, isVerified: () => false, trustKnown: () => true });
  assert.deepEqual(counts, { eligible: 3, voters: 2, offBallotBallots: 1, notOnListBallots: 1 });
  // The list not readable on the mover's device: how many could vote is in the plan, the rest is left out.
  assert.deepEqual(endCounts({ read: asRead(made()), ids: null, allocations: BALLOTS, ...nobody }), { eligible: 3 });
  const log = parseStageLog(stageLogValue(withLogEntry([], { stage: 'mandate', at: T0, by: AMINA, ...counts, ended: 'atClose' })));
  assert.deepEqual(log, [{ stage: 'mandate', at: T0, by: AMINA, ...counts, ended: 'atClose' }]);
  assert.deepEqual(parseStageLog(JSON.stringify([{ stage: 'mandate', at: T0, by: AMINA, notOnListBallots: -1 }])), []);
});

test('the end of a vote of verified members is recorded as before', () => {
  const verified = { isVerified: (a: string) => a.toLowerCase() === AMINA.toLowerCase(), trustKnown: () => true };
  const v1 = asRead(made({ who: undefined, listed: undefined, recent: undefined }));
  assert.deepEqual(endCounts({ read: v1, ids: [AMINA], allocations: BALLOTS, ...verified }), { eligible: 1, voters: 1, nonVerifiedBallots: 0, offBallotBallots: 2 });
  assert.deepEqual(endCounts({ read: { kind: 'none' }, ids: null, allocations: BALLOTS, ...verified }), { voters: 3, nonVerifiedBallots: 2 });
  assert.deepEqual(endCounts({ read: v1, ids: [AMINA], allocations: BALLOTS, isVerified: () => false, trustKnown: () => false }), { eligible: 1, voters: 1, offBallotBallots: 2 });
  assert.deepEqual(endCounts({ read: v1, ids: null, allocations: null, ...nobody }), {});
});

test('the date of the members rule is a full UTC time, the same on every device', () => {
  assert.match(MEMBERS_VOTE_FROM, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.ok(Number.isFinite(Date.parse(MEMBERS_VOTE_FROM)));
});
