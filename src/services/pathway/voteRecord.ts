// The record of a vote's start (`stage_log`), when it was not saved. An open vote of verified members
// (`v: 1`) keeps its closing time and its ballot only while its start is on record or its plan is less
// than a day old (plan.ts `planCounts`): a start whose record failed would lose both a day later. The
// app of anyone who can move the issue on writes the missing entry (useVoteRecord.ts). Pure.
import type { StageLogEntry, Step } from '../../types/pathway';
import { STAGE_LOG_PROPERTY, planOnRecord, stageLogValue, type VotePlanRead } from './plan.ts';

/** How long the mover's own app is left to write it (it comes right after the move). */
export const RECORD_WAIT_MS = 20_000;

/**
 * The entry to add for the vote an issue is in, as the start itself would have written it, or null
 * when none is missing. `vote` is the plan that counts (`votePlanFor`): one gone stale is never brought
 * back, as the vote has gone on without it.
 */
export function missingVoteRecord(stage: Step | null | undefined, vote: VotePlanRead, log: readonly StageLogEntry[]): StageLogEntry | null {
  if (stage !== 'vote' || vote.kind !== 'plan') return null;
  const { plan } = vote;
  if (plan.v !== 1 || plan.mode !== 'open') return null;
  if (planOnRecord(plan, { [STAGE_LOG_PROPERTY]: stageLogValue(log) })) return null;
  return { stage: 'vote', at: plan.setAt, by: plan.setBy };
}
