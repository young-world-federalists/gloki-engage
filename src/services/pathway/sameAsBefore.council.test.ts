// What must not change for the votes that were there before members votes (council
// plan, December 2026, package A). Written before the change, against the code of
// 00de447: the strings below are what that code wrote.
//   npm run test:council
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asOpenVote, extendClose, makeVotePlan, parseVotePlan, PLAN_UNRECORDED_MS, votePlanFor, votePlanValue, withBallot, VOTE_PLAN_PROPERTY } from './plan.ts';
import { tallyOnBallot, votersAmong } from './ballotRule.ts';
import { voteRules } from './decisions.ts';

const AMINA = '0xAaAa000000000000000000000000000000000001';
const BEN = '0xBbBb000000000000000000000000000000000003';
const T0 = '2027-01-04T15:00:00.000Z';
const iso = (hours: number) => new Date(Date.parse(T0) + hours * 3600_000).toISOString();

const OPEN = '{"v":1,"mode":"open","rules":{"needsBacker":true,"close":"fixed","resultsAfterVoting":true},"closesAt":"2027-01-09T15:00:00.000Z","setAt":"2027-01-04T15:00:00.000Z","setBy":"0xAaAa000000000000000000000000000000000001","ballot":["1","3"],"leftOff":[{"id":"2","why":"noBacker"}],"changes":[]}';
const CHANGED = '{"v":1,"mode":"open","rules":{"needsBacker":true,"close":"fixed","resultsAfterVoting":true},"closesAt":"2027-01-09T15:00:00.000Z","setAt":"2027-01-04T15:00:00.000Z","setBy":"0xAaAa000000000000000000000000000000000001","ballot":["1","2","3"],"leftOff":[],"ballotAt":"2027-01-04T15:30:00.000Z","changes":[{"at":"2027-01-04T17:00:00.000Z","by":"0xBbBb000000000000000000000000000000000003","closesAt":"2027-01-10T15:00:00.000Z"}]}';
const SECRET = '{"v":1,"mode":"secret","rules":{"needsBacker":true,"close":"fixed","resultsAfterVoting":true},"closesAt":"2027-01-09T15:00:00.000Z","setAt":"2027-01-04T15:00:00.000Z","setBy":"0xAaAa000000000000000000000000000000000001","ballot":["1"],"leftOff":[],"changes":[]}';
const MADE_OPEN = SECRET.replace('"mode":"secret"', '"mode":"open"');

const start = { rules: voteRules('A'), closesAt: iso(120), setAt: T0, setBy: AMINA };
const plan = (r: ReturnType<typeof makeVotePlan>) => {
  assert.equal(r.ok, true);
  return (r as Extract<typeof r, { ok: true }>).plan;
};

test('a verified vote writes the same bytes as before', () => {
  const open = plan(makeVotePlan({ ...start, mode: 'open', ballot: { ballot: ['1', '3'], leftOff: [{ id: '2', why: 'noBacker' }] } }));
  assert.equal(votePlanValue(open), OPEN);
  const again = withBallot(open, { ballot: ['1', '2', '3'], leftOff: [] }, iso(0.5));
  assert.equal(again.ok, true);
  const moved = extendClose((again as Extract<typeof again, { ok: true }>).plan, { at: iso(2), by: BEN, closesAt: iso(144) });
  assert.equal(moved.ok, true);
  assert.equal(votePlanValue((moved as Extract<typeof moved, { ok: true }>).plan), CHANGED);
  const secret = plan(makeVotePlan({ ...start, mode: 'secret', ballot: { ballot: ['1'], leftOff: [] } }));
  assert.equal(votePlanValue(secret), SECRET);
  assert.equal(votePlanValue(asOpenVote(secret)), MADE_OPEN);
});

test('a v: 1 value reads as before, and a `who` in it is dropped', () => {
  for (const raw of [OPEN, CHANGED, SECRET, MADE_OPEN]) {
    const read = parseVotePlan(raw);
    assert.equal(read.kind, 'plan');
    assert.equal(votePlanValue((read as Extract<typeof read, { kind: 'plan' }>).plan), raw);
    const withWho = parseVotePlan(JSON.stringify({ ...JSON.parse(raw), who: 'members', listed: 4, recent: 1 }));
    assert.deepEqual(withWho, read);
  }
});

test('an open v: 1 plan whose move is not on record still stops counting after a day', () => {
  const props = { [VOTE_PLAN_PROPERTY]: OPEN };
  assert.equal(votePlanFor(props, 'vote', Date.parse(T0) + PLAN_UNRECORDED_MS - 1).kind, 'plan');
  assert.equal(votePlanFor(props, 'vote', Date.parse(T0) + PLAN_UNRECORDED_MS).kind, 'none');
  assert.equal(votePlanFor({ [VOTE_PLAN_PROPERTY]: SECRET }, 'vote', Date.parse(iso(500))).kind, 'plan');
});

test('without a voter list the tally counts every ballot, as before', () => {
  const ballots = { [AMINA]: { '1': 16 }, [BEN]: { '1': 1, '2': 4 }, stranger: { '1': 9, '9': 4 } };
  const tally = tallyOnBallot(ballots, ['1', '2']);
  assert.deepEqual(tally.totals, { '1': 8, '2': 2 });
  assert.equal(tally.offBallotBallots, 1);
  assert.equal(votersAmong(ballots, [AMINA.toLowerCase(), BEN]), 2);
});
