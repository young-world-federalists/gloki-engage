// node --test src/services/pathway/voteRecord.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeVotePlan, resultIsOut, stageLogValue, votePlanFor, votePlanValue, withLogEntry } from './plan.ts';
import { voteRules } from './decisions.ts';
import { missingVoteRecord } from './voteRecord.ts';

const H = 3600e3;
const t0 = Date.parse('2027-01-05T12:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();
function planned(over: Partial<Parameters<typeof makeVotePlan>[0]> = {}) {
  const made = makeVotePlan({ mode: 'open', rules: voteRules(), closesAt: iso(t0 + 120 * H), setAt: iso(t0), setBy: '0xA', ballot: { ballot: ['1'], leftOff: [{ id: '2', why: 'noBacker' }] }, ...over });
  assert.ok(made.ok);
  return { vote_plan: votePlanValue(made.plan) };
}

test('a start that was not recorded is recorded late, and the vote keeps its ballot and closing time', () => {
  const props = planned();
  const entry = missingVoteRecord('vote', votePlanFor(props, 'vote', t0 + 2 * H), []);
  assert.ok(entry);
  assert.equal(votePlanFor(props, 'vote', t0 + 25 * H).kind, 'none');
  const saved = { ...props, stage_log: stageLogValue(withLogEntry([], entry)) };
  assert.equal(votePlanFor(saved, 'vote', t0 + 25 * H).kind, 'plan');
  assert.equal(resultIsOut(saved, 'vote', t0 + 121 * H), true);
});

test('nothing is written when the start is on record, before the vote, or for a plan that no longer counts', () => {
  const read = votePlanFor(planned(), 'vote', t0 + H);
  assert.equal(missingVoteRecord('vote', read, [{ stage: 'vote', at: iso(t0 + 5000), by: '0xA' }]), null);
  assert.equal(missingVoteRecord('proposals', read, []), null);
  assert.equal(missingVoteRecord('vote', votePlanFor(planned(), 'vote', t0 + 25 * H), []), null);
});

test('a members vote and a secret vote never lose their plan, so nothing is written for them', () => {
  assert.equal(missingVoteRecord('vote', votePlanFor(planned({ who: 'members', listed: 4 }), 'vote', t0 + H), []), null);
  assert.equal(missingVoteRecord('vote', votePlanFor(planned({ mode: 'secret' }), 'vote', t0 + H), []), null);
});
