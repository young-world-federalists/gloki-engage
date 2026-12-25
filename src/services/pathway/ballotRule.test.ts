import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkPlan,
  legacyBallot,
  ruleBallot,
  sameBallot,
  tallyOnBallot,
  votersAmong,
  type LegacyBoardSolution,
  type LegacyVoteSolution,
  type RuleBallotInput,
  type RuleSolution,
} from './ballotRule.ts';
import { voteRules } from './decisions.ts';
import type { VotePlanV1 } from '../../types/pathway';

// ─── Today's ballot, as an oracle ──────────────────────────────────────────
// A frozen copy of the ballot block of src/components/collaboration/flows/voting/QVFlow.tsx
// (main 715adbb lines 202-225; lines 213-242 on pw/redesign at ea6ea67), with its types and the
// fields the ballot does not use cut down. `legacyBallot` must give the same ids in the same order.
interface QvProposal { id: string; text: string; author: string; timestamp: string | number }
interface ExpertReview { expert: string; metrics: string[]; note?: string; timestamp: number }
interface ApprovalProposal {
  id: string; text: string; author: string; timestamp: number | string;
  commitments?: string[]; metrics?: string[]; expertReviews?: ExpertReview[]; causeId?: string;
}
interface BallotSolution { id: string; text: string; author: string; commitments: string[]; metrics: string[]; reviewed: boolean }

function todaysBallot(
  qvProposals: Record<string, QvProposal>,
  approvalProposals: Record<string, ApprovalProposal>,
  sv: { poll: { labels: string[] } } | null,
): string[] {
  // ── Build the ballot: join qv (mechanics) + approval (spine), reviewed-only ──
  const qvList = Object.values(qvProposals).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
  const merged: BallotSolution[] = qvList.map((q) => {
    const twin = approvalProposals[q.id];
    const reviews = twin?.expertReviews ?? [];
    const metrics = Array.from(new Set([...(twin?.metrics ?? []), ...reviews.flatMap((rv) => rv.metrics)]));
    return {
      id: q.id,
      text: twin?.text ?? q.text,
      author: twin?.author ?? q.author,
      commitments: twin?.commitments ?? [],
      metrics,
      reviewed: reviews.length > 0,
    };
  });
  const reviewedList = merged.filter((m) => m.reviewed);
  const openBallot = reviewedList.length > 0 ? reviewedList : merged; // graceful fallback
  // A secret poll fixed its choices when it was opened: the ballot is those, in that order.
  const ballot = sv
    ? sv.poll.labels.flatMap((id) => merged.filter((m) => m.id === id))
    : openBallot;
  return ballot.map((b) => b.id);
}

const review = (expert: string): ExpertReview => ({ expert, metrics: ['m'], timestamp: 1 });
const qv = (id: string, timestamp: string | number): QvProposal => ({ id, text: `t${id}`, author: 'a', timestamp });
const ap = (id: string, reviews: ExpertReview[] = []): ApprovalProposal => ({ id, text: `t${id}`, author: 'a', timestamp: 0, expertReviews: reviews });

function sameAsToday(
  qvProposals: Record<string, QvProposal>,
  approvalProposals: Record<string, ApprovalProposal>,
  labels: string[] | null = null,
): void {
  const ours = legacyBallot({
    voteSolutions: qvProposals as Record<string, LegacyVoteSolution>,
    boardSolutions: approvalProposals as Record<string, LegacyBoardSolution>,
    pollLabels: labels,
  });
  assert.deepEqual(ours.ballot, todaysBallot(qvProposals, approvalProposals, labels ? { poll: { labels } } : null));
}

test('legacyBallot: no reviews puts every solution on, by time', () => {
  const q = { 1: qv('1', 3000), 2: qv('2', 1000), 3: qv('3', 2000) };
  const a = { 1: ap('1'), 2: ap('2'), 3: ap('3') };
  sameAsToday(q, a);
  assert.deepEqual(legacyBallot({ voteSolutions: q, boardSolutions: a }).ballot, ['2', '3', '1']);
});

test('legacyBallot: once one solution has a review, only reviewed ones are on', () => {
  const q = { 1: qv('1', 1000), 2: qv('2', 2000), 3: qv('3', 3000) };
  const a = { 1: ap('1'), 2: ap('2', [review('x')]), 3: ap('3', [review('y'), review('z')]) };
  sameAsToday(q, a);
  const out = legacyBallot({ voteSolutions: q, boardSolutions: a });
  assert.deepEqual(out.ballot, ['2', '3']);
  assert.deepEqual(out.all, ['1', '2', '3']);
});

test('legacyBallot: every solution reviewed, missing twins, string and equal times', () => {
  sameAsToday({ a: qv('a', '2026-12-01T10:00:00Z'), b: qv('b', '2026-11-01T10:00:00Z') }, { a: ap('a', [review('x')]), b: ap('b', [review('x')]) });
  // A solution the solutions' list does not have counts as not reviewed.
  sameAsToday({ 1: qv('1', 5), 2: qv('2', 5), 3: qv('3', 5) }, { 2: ap('2', [review('x')]) });
  sameAsToday({ 1: qv('1', 5), 2: qv('2', 5), 3: qv('3', 5) }, {});
  // A review of a solution the vote's list lacks changes nothing.
  sameAsToday({ 1: qv('1', 5) }, { 9: ap('9', [review('x')]) });
  // A time that cannot be read sorts as today's does.
  sameAsToday({ 1: qv('1', 'not a date'), 2: qv('2', 1), 3: qv('3', 0) }, {});
});

test('legacyBallot: a secret poll is its labels, in poll order, known ids only', () => {
  const q = { 1: qv('1', 1), 2: qv('2', 2), 3: qv('3', 3) };
  const a = { 1: ap('1', [review('x')]), 2: ap('2'), 3: ap('3') };
  sameAsToday(q, a, ['3', '1', '2']);
  sameAsToday(q, a, ['3', 'gone', '3']);
  sameAsToday(q, a, []);
  assert.deepEqual(legacyBallot({ voteSolutions: q, boardSolutions: a, pollLabels: ['3', '1', '2'] }).ballot, ['3', '1', '2']);
});

test('legacyBallot: equal to today on many random fixtures', () => {
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let round = 0; round < 300; round++) {
    const n = Math.floor(rand() * 8);
    const q: Record<string, QvProposal> = {};
    const a: Record<string, ApprovalProposal> = {};
    for (let i = 1; i <= n; i++) {
      const id = rand() < 0.2 ? `p${i}` : String(i);
      q[id] = qv(id, rand() < 0.3 ? 1000 : Math.floor(rand() * 5) * 1000);
      if (rand() < 0.8) a[id] = { ...ap(id), expertReviews: rand() < 0.25 ? [review('e')] : rand() < 0.5 ? [] : undefined };
    }
    const labels = rand() < 0.25 ? Object.keys(q).filter(() => rand() < 0.7).reverse() : null;
    sameAsToday(q, a, labels);
  }
});

// ─── The rule ballot ───────────────────────────────────────────────────────

const WRITER = '0xAaAa000000000000000000000000000000000001';
const CO = '0xAaAa000000000000000000000000000000000002';
const BEN = '0xBbBb000000000000000000000000000000000003';
const CAROL = '0xCcCc000000000000000000000000000000000004';
const STRANGER = '0xDdDd000000000000000000000000000000000005';
const MEMBERS = [WRITER, CO, BEN, CAROL];

const sol = (id: string, timestamp: number, extra: Partial<RuleSolution> = {}): RuleSolution => ({
  id, author: WRITER, coAuthors: [], timestamp, mergedInto: null, ...extra,
});

function input(backings: RuleBallotInput['backings'], solutions: RuleSolution[] = [sol('1', 100), sol('2', 50), sol('3', 200)]): RuleBallotInput {
  return { solutions, backings, members: MEMBERS };
}

test('ruleBallot without needsBacker: every solution not merged, by creation time', () => {
  for (const letter of ['B', 'C'] as const) {
    const out = ruleBallot(input({}, [sol('1', 100), sol('2', 50), sol('3', 200, { mergedInto: '1' }), sol('4', 50)]), voteRules(letter));
    assert.deepEqual(out.ballot, ['2', '4', '1']);
    assert.deepEqual(out.leftOff, [{ id: '3', why: 'merged' }]);
  }
});

test('ruleBallot with needsBacker: only solutions a member other than the writer backs', () => {
  const rules = voteRules('A');
  assert.equal(rules.needsBacker, true);
  const out = ruleBallot(input({ [BEN]: { 1: true }, [CAROL]: { 3: true } }), rules);
  assert.deepEqual(out.ballot, ['1', '3']);
  assert.deepEqual(out.leftOff, [{ id: '2', why: 'noBacker' }]);
});

test('a backer who is the writer, a listed co-author, or not a member does not count', () => {
  const rules = voteRules('A');
  const solutions = [sol('1', 1, { coAuthors: [CO] })];
  const off = [{ id: '1', why: 'noBacker' }];
  assert.deepEqual(ruleBallot(input({ [WRITER]: { 1: true } }, solutions), rules).leftOff, off);
  assert.deepEqual(ruleBallot(input({ [CO]: { 1: true } }, solutions), rules).leftOff, off);
  assert.deepEqual(ruleBallot(input({ [STRANGER]: { 1: true } }, solutions), rules).leftOff, off);
  assert.deepEqual(ruleBallot(input({ [WRITER]: { 1: true }, [CO]: { 1: true }, [STRANGER]: { 1: true } }, solutions), rules).leftOff, off);
  // A withdrawn backing (the demo keeps it as false) does not count either.
  assert.deepEqual(ruleBallot(input({ [BEN]: { 1: false } }, solutions), rules).leftOff, off);
  // One member besides them is enough, whatever the letter case of the ids.
  assert.deepEqual(ruleBallot(input({ [BEN.toLowerCase()]: { 1: true } }, solutions), rules).ballot, ['1']);
  // The co-author of the issue, not of the solution, counts like anyone.
  assert.deepEqual(ruleBallot(input({ [CO]: { 1: true } }, [sol('1', 1)]), rules).ballot, ['1']);
});

test('a merged solution stays off even when backed', () => {
  const out = ruleBallot(input({ [BEN]: { 1: true, 2: true } }, [sol('1', 1, { mergedInto: '2' }), sol('2', 2)]), voteRules('A'));
  assert.deepEqual(out, { ballot: ['2'], leftOff: [{ id: '1', why: 'merged' }] });
});

test('with join times, a member who joined after the moment judged does not count', () => {
  const at = { [BEN]: 5000, [CAROL]: 1000 };
  const base = { ...input({ [BEN]: { 1: true } }, [sol('1', 1)]), joinedAt: at };
  assert.deepEqual(ruleBallot({ ...base, asOf: 2000 }, voteRules('A')).ballot, []);
  assert.deepEqual(ruleBallot({ ...base, asOf: 6000 }, voteRules('A')).ballot, ['1']);
  // Without a moment, everyone listed counts.
  assert.deepEqual(ruleBallot(base, voteRules('A')).ballot, ['1']);
});

test('sameBallot compares order and reasons', () => {
  const a = { ballot: ['1', '2'], leftOff: [{ id: '3', why: 'noBacker' as const }] };
  assert.equal(sameBallot(a, { ballot: ['1', '2'], leftOff: [{ id: '3', why: 'noBacker' }] }), true);
  assert.equal(sameBallot(a, { ballot: ['2', '1'], leftOff: [{ id: '3', why: 'noBacker' }] }), false);
  assert.equal(sameBallot(a, { ballot: ['1', '2'], leftOff: [{ id: '3', why: 'merged' }] }), false);
});

// ─── checkPlan ─────────────────────────────────────────────────────────────

function plan(over: Partial<VotePlanV1>): VotePlanV1 {
  return {
    v: 1, mode: 'open', rules: voteRules('A'), closesAt: '2027-01-09T15:00:00.000Z', setAt: '2027-01-04T15:00:00.000Z',
    setBy: WRITER, ballot: [], leftOff: [], changes: [], ...over,
  };
}

test('checkPlan flags a left-off solution that met the rule', () => {
  // The mover's app had an old member list without Ben, and left solution 2 off.
  const p = plan({ ballot: ['1'], leftOff: [{ id: '2', why: 'noBacker' }] });
  const now = input({ [CAROL]: { 1: true }, [BEN]: { 2: true } }, [sol('1', 1), sol('2', 2)]);
  assert.deepEqual(checkPlan(p, now), { ok: false, missed: ['2'] });
});

test('checkPlan agrees with a sound ballot, and flags a solution missing from both lists', () => {
  const now = input({ [CAROL]: { 1: true } }, [sol('1', 1), sol('2', 2)]);
  assert.deepEqual(checkPlan(plan({ ballot: ['1'], leftOff: [{ id: '2', why: 'noBacker' }] }), now), { ok: true, missed: [] });
  // A solution added after the ballot was computed, never rewritten: with needsBacker it has none, so nothing is missed.
  assert.equal(checkPlan(plan({ ballot: ['1'], leftOff: [] }), now).ok, true);
  // By the plan's own rules: without needsBacker, it should have been on.
  const open = plan({ rules: voteRules('B'), ballot: ['1'], leftOff: [] });
  assert.deepEqual(checkPlan(open, now), { ok: false, missed: ['2'] });
});

test('checkPlan does not flag a merge accepted during the vote, nor a backer who joined later', () => {
  const p = plan({ ballot: ['1', '2'], leftOff: [{ id: '3', why: 'noBacker' }] });
  const merged = input({ [BEN]: { 1: true, 2: true } }, [sol('1', 1), sol('2', 2, { mergedInto: '1' }), sol('3', 3)]);
  assert.equal(checkPlan(p, merged).ok, true);
  // Dee backed 3 as a guest and joined after the ballot was made.
  const late = { ...input({ [BEN]: { 1: true, 2: true }, [STRANGER]: { 3: true } }, [sol('1', 1), sol('2', 2), sol('3', 3)]), members: [...MEMBERS, STRANGER] };
  assert.equal(checkPlan(p, late).ok, false);
  const joinedAt = { [STRANGER]: Date.parse('2027-01-05T00:00:00Z') };
  assert.equal(checkPlan(p, { ...late, joinedAt }).ok, true);
  assert.equal(checkPlan(plan({ ...p, ballotAt: '2027-01-06T00:00:00.000Z' }), { ...late, joinedAt }).ok, false);
});

// ─── tallyOnBallot ─────────────────────────────────────────────────────────

test('tallyOnBallot counts hearts on the ballot only, and the ballots that gave any elsewhere', () => {
  const allocations = {
    [BEN]: { 1: 9, 2: 16 },
    [CAROL]: { 1: 4, 3: 25 },
    [WRITER]: { 3: 1, 4: 0 },
  };
  assert.deepEqual(tallyOnBallot(allocations, ['1', '2']), { totals: { 1: 5, 2: 4 }, offBallotBallots: 2, notOnListBallots: 0 });
  assert.deepEqual(tallyOnBallot({}, ['1']), { totals: {}, offBallotBallots: 0, notOnListBallots: 0 });
});

// ─── votersAmong ───────────────────────────────────────────────────────────

test('votersAmong counts the ballots of the people who may vote only, in any letter case', () => {
  const allocations = { [BEN]: { 1: 9 }, [CAROL]: { 2: 4 }, '0xStranger': { 1: 1 } };
  assert.equal(votersAmong(allocations, [BEN.toLowerCase(), CAROL.toUpperCase(), WRITER]), 2);
  assert.equal(votersAmong(allocations, [WRITER]), 0);
  assert.equal(votersAmong({}, [BEN]), 0);
  // Not known yet: no count.
  assert.equal(votersAmong(allocations, null), null);
});
