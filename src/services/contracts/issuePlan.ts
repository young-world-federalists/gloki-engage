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
  logEntryFor,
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

/**
 * The vote plan as stored now, whatever the issue's step (to rewrite one). Refused with
 * `alreadySetUp` once the issue links a secret ballot: its poll holds the solutions and the closing
 * time then, and a plan that says something else would end the vote for its readers too early.
 */
async function storedPlan(serverUrl: string, publicKey: string, issueId: string): Promise<VotePlan> {
  const props = await properties(serverUrl, publicKey, issueId);
  if (props[SECRET_BALLOT_PROPERTY]) throw new PlanRefused('alreadySetUp');
  const read = parseVotePlan(props[VOTE_PLAN_PROPERTY]);
  if (read.kind !== 'plan') throw new PlanRefused(read.kind === 'none' ? 'noPlan' : 'unreadable');
  return read.plan;
}

/**
 * Writes the vote plan, before the move to Vote (`makeVotePlan`). A plan left by a failed move
 * is overwritten by the next try. The issue is read again just before: once it is at the Vote
 * (someone else started it) this refuses with `alreadyMoved`, so a sheet left open never rewrites
 * a vote that is running. Resolves with the value it replaced, for `settleStart`.
 */
export async function saveVotePlan(serverUrl: string, publicKey: string, issueId: string, plan: VotePlan): Promise<string | null> {
  const [props, stage] = await Promise.all([
    properties(serverUrl, publicKey, issueId),
    contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_stage', values: {} } as IMethod }),
  ]);
  if (stage === 'vote' || stage === 'mandate') throw new PlanRefused('alreadyMoved');
  if (typeof stage !== 'string' || !STEPS.includes(stage)) throw new PlanRefused('unreadable');
  if (props[SECRET_BALLOT_PROPERTY]) throw new PlanRefused('alreadySetUp');
  await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(plan));
  return props[VOTE_PLAN_PROPERTY] ?? null;
}

const samePlan = (a: VotePlan, b: VotePlan): boolean => a.setAt === b.setAt && a.setBy === b.setBy;

/**
 * Whose start of the vote stands, once `mine` was written and the move was sent. Two people can start
 * at the same moment: both plans are written, and one move goes through.
 * - `moved` (this app saw its own move go through): the plan on the issue has to be `mine`; another
 *   mover's, written over it in between, is put right.
 * - else: `mine` when the issue is at the Vote with `mine` and no other mover is on record; `other`
 *   when someone else started it, and then the plan `mine` replaced (`before`) is put back if it is
 *   theirs; `none` while the issue is not at the Vote.
 */
export async function settleStart(
  serverUrl: string, publicKey: string, issueId: string, mine: VotePlan, before: string | null, moved: boolean,
): Promise<'mine' | 'other' | 'none'> {
  const [props, stage] = await Promise.all([
    properties(serverUrl, publicKey, issueId),
    contractRead({ serverUrl, publicKey, contractId: issueId, method: { name: 'get_stage', values: {} } as IMethod }),
  ]);
  const stored = parseVotePlan(props[VOTE_PLAN_PROPERTY]);
  const isMine = stored.kind === 'plan' && samePlan(stored.plan, mine);
  const linked = !!props[SECRET_BALLOT_PROPERTY];
  if (moved) {
    if (!isMine && !linked) await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(mine));
    return 'mine';
  }
  if (stage !== 'vote' && stage !== 'mandate') return 'none';
  const mover = logEntryFor(parseStageLog(props[STAGE_LOG_PROPERTY]), 'vote')?.by ?? null;
  const byOther = mover !== null && mover.toLowerCase() !== publicKey.toLowerCase();
  if (isMine && !byOther && stage === 'vote') return 'mine';
  const theirs = parseVotePlan(before);
  if (isMine && byOther && theirs.kind === 'plan' && theirs.plan.setBy.toLowerCase() === mover.toLowerCase()) {
    await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(theirs.plan));
  }
  return 'other';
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

/**
 * An author's choice, while no secret ballot is linked: the vote planned as secret is held as an
 * open one that closes at `closesAt`. One write, so no reader ever sees it open with the old time.
 * `ballotAt` puts the plan on record (an open plan that is not would stop counting after a day);
 * the ballot is as it was, so it is the time the plan was made.
 */
export async function makeVoteOpen(serverUrl: string, publicKey: string, issueId: string, closesAt: string): Promise<VotePlan> {
  const next = withSecretClose(await storedPlan(serverUrl, publicKey, issueId), closesAt);
  if (!next.ok) throw new PlanRefused(next.why);
  const plan: VotePlan = { ...asOpenVote(next.plan), ballotAt: next.plan.ballotAt ?? next.plan.setAt };
  await setProperty(serverUrl, publicKey, issueId, VOTE_PLAN_PROPERTY, votePlanValue(plan));
  return plan;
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
  const next = withSecretClose(await storedPlan(serverUrl, publicKey, issueId), closesAt);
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
