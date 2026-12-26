// An issue's plans, read and written (PLAN.md 5.5.3): the properties
// `vote_plan`, `stage_plan` and `stage_log`, through the issue's existing
// `get_properties` and `set_property` (silent: an author's app writes them with
// no passkey; the contract lets only the issue's authors write). Shapes and
// rules are in services/pathway/plan.ts; what goes on a ballot in
// services/pathway/ballotRule.ts. Works on both data layers (api.ts).
//
// Nothing here reads or stores anything about members: a ballot's inputs are
// the issue's solutions and backings, and the caller's member list.
import { contractRead, contractWrite } from '../api';
import type { IMethod } from '../interfaces';
import type { StageLogEntry, StagePlanV1, Step, VoteChange, VotePlan } from '../../types/pathway';
import type { Backings, BallotResult, RuleSolution } from '../pathway/ballotRule';
import {
  STAGE_LOG_PROPERTY,
  STAGE_PLAN_PROPERTY,
  VOTE_PLAN_PROPERTY,
  asOpenVote,
  extendClose,
  parseStageLog,
  parseVotePlan,
  stageLogValue,
  stagePlanFor,
  stagePlanValue,
  votePlanFor,
  votePlanValue,
  withBallot,
  withLogEntry,
  withSecretClose,
  type VotePlanRead,
} from '../pathway/plan';
import { SECRET_BALLOT_PROPERTY } from './secretBallot';

/** A plan write this app refuses, by its reason (for the screen to word). */
export class PlanRefused extends Error {
  readonly why: string;
  constructor(why: string) {
    super(`The vote plan was not changed: ${why}`);
    this.name = 'PlanRefused';
    this.why = why;
  }
}

export interface IssuePlans {
  /** The issue's step, or null when the issue does not say one this app knows. */
  stage: Step | null;
  /** The vote plan that counts: none unless the issue is in Vote or Mandate. */
  vote: VotePlanRead;
  /** The planned date that counts: only while its step is the issue's step. */
  stagePlan: StagePlanV1 | null;
  log: StageLogEntry[];
}

const STEPS: readonly string[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];

async function properties(serverUrl: string, publicKey: string, issueId: string): Promise<Record<string, string>> {
  const raw = await contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_properties', values: {} } as IMethod });
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, string>) : {};
}

async function setProperty(serverUrl: string, publicKey: string, issueId: string, key: string, value: string): Promise<void> {
  const result = await contractWrite({ serverUrl, publicKey, contractId: issueId, method: { name: 'set_property', values: { key, value } } as IMethod });
  // The demo layer answers a refusal instead of throwing.
  if (result && typeof result === 'object' && typeof (result as { error?: unknown }).error === 'string') {
    throw new Error((result as { error: string }).error);
  }
}

/** The issue's step and plans, read now (for a page without an issue snapshot, or before a write). */
export async function readIssuePlans(serverUrl: string, publicKey: string, issueId: string): Promise<IssuePlans> {
  const [props, rawStage] = await Promise.all([
    properties(serverUrl, publicKey, issueId),
    contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_stage', values: {} } as IMethod }),
  ]);
  const stage = typeof rawStage === 'string' && STEPS.includes(rawStage) ? (rawStage as Step) : null;
  return {
    stage,
    vote: votePlanFor(props, stage),
    stagePlan: stagePlanFor(props, stage),
    log: parseStageLog(props[STAGE_LOG_PROPERTY]),
  };
}

/** The vote plan as stored, whatever the issue's step (to rewrite one). */
async function storedPlan(serverUrl: string, publicKey: string, issueId: string): Promise<VotePlan> {
  const read = parseVotePlan((await properties(serverUrl, publicKey, issueId))[VOTE_PLAN_PROPERTY]);
  if (read.kind !== 'plan') throw new PlanRefused(read.kind === 'none' ? 'noPlan' : 'unreadable');
  return read.plan;
}

/**
 * Writes the vote plan, before the move to Vote (`makeVotePlan`). A plan left by a failed move
 * is overwritten by the next try.
 */
export async function saveVotePlan(serverUrl: string, publicKey: string, issueId: string, plan: VotePlan): Promise<void> {
  await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(plan));
}

/**
 * After the move to Vote: writes the ballot computed again, once, if it differs from the plan's
 * (`sameBallot`). Refused with `alreadyRewritten` when it was written before.
 */
export async function saveBallotOnce(serverUrl: string, publicKey: string, issueId: string, ballot: BallotResult, at: string): Promise<VotePlan> {
  const next = withBallot(await storedPlan(serverUrl, publicKey, issueId), ballot, at);
  if (!next.ok) throw new PlanRefused(next.why);
  await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(next.plan));
  return next.plan;
}

/** Moves a fixed close of an open vote later (`extendClose`), from the plan as stored now. */
export async function saveCloseChange(serverUrl: string, publicKey: string, issueId: string, change: VoteChange): Promise<VotePlan> {
  const next = extendClose(await storedPlan(serverUrl, publicKey, issueId), change);
  if (!next.ok) throw new PlanRefused(next.why);
  await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(next.plan));
  return next.plan;
}

/** Makes a secret plan open: the secret set-up failed because someone voted openly first. */
export async function saveOpenVote(serverUrl: string, publicKey: string, issueId: string): Promise<VotePlan> {
  const plan = asOpenVote(await storedPlan(serverUrl, publicKey, issueId));
  await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(plan));
  return plan;
}

/**
 * Sets a secret plan's closing time again, before its ballot is set up (`withSecretClose`).
 * Refused with `alreadySetUp` once the issue links a secret ballot: its poll holds the time then.
 */
export async function saveSecretClose(serverUrl: string, publicKey: string, issueId: string, closesAt: string): Promise<VotePlan> {
  const props = await properties(serverUrl, publicKey, issueId);
  if (props[SECRET_BALLOT_PROPERTY]) throw new PlanRefused('alreadySetUp');
  const read = parseVotePlan(props[VOTE_PLAN_PROPERTY]);
  if (read.kind !== 'plan') throw new PlanRefused(read.kind === 'none' ? 'noPlan' : 'unreadable');
  const next = withSecretClose(read.plan, closesAt);
  if (!next.ok) throw new PlanRefused(next.why);
  await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(next.plan));
  return next.plan;
}

/** Writes a planned date for Causes or Solutions (`makeStagePlan`); never touches the vote plan. */
export async function saveStagePlan(serverUrl: string, publicKey: string, issueId: string, plan: StagePlanV1): Promise<void> {
  await setProperty(serverUrl, publicKey, issueId, STAGE_PLAN_PROPERTY, stagePlanValue(plan));
}

/**
 * Adds an entry to the issue's log, read fresh just before. Two authors writing at the same
 * moment can lose one entry; a failed append must never block the move it records.
 */
export async function appendStageLog(serverUrl: string, publicKey: string, issueId: string, entry: StageLogEntry): Promise<StageLogEntry[]> {
  const log = withLogEntry(parseStageLog((await properties(serverUrl, publicKey, issueId))[STAGE_LOG_PROPERTY]), entry);
  await setProperty(serverUrl, publicKey, issueId, STAGE_LOG_PROPERTY, stageLogValue(log));
  return log;
}

/**
 * What a ballot is computed from: the issue's solutions and their backings, from the contract
 * that holds the solutions (the issue itself on a real issue; its solutions' sub-contract in
 * demo). The member list comes from the community, at the caller.
 */
export async function readBallotSources(serverUrl: string, publicKey: string, solutionsContractId: string): Promise<{ solutions: RuleSolution[]; backings: Backings }> {
  const ask = (name: string) => contractRead({ serverUrl, publicKey, contractId: solutionsContractId, method: { name, values: {} } as IMethod });
  const [rawSolutions, rawBackings] = await Promise.all([ask('get_proposals'), ask('get_approvals')]);
  const listed = rawSolutions && typeof rawSolutions === 'object' ? Object.values(rawSolutions as Record<string, Record<string, unknown>>) : [];
  const solutions: RuleSolution[] = listed
    .filter((p) => p && typeof p === 'object' && (typeof p.id === 'string' || typeof p.id === 'number'))
    .map((p) => ({
      id: String(p.id),
      author: typeof p.author === 'string' ? p.author : '',
      coAuthors: Array.isArray(p.coAuthors) ? p.coAuthors.map(String) : [],
      timestamp: typeof p.timestamp === 'number' || typeof p.timestamp === 'string' ? p.timestamp : 0,
      mergedInto: typeof p.mergedInto === 'string' && p.mergedInto ? p.mergedInto : null,
    }));
  const backings = rawBackings && typeof rawBackings === 'object' && !Array.isArray(rawBackings) ? (rawBackings as Backings) : {};
  return { solutions, backings };
}
