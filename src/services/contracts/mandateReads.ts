// What a mandate's record and its backing are read from and written to (PLAN.md
// 5.2 W1-G). Read-only resolves only: no read here deploys or joins a contract,
// so opening a mandate never writes. Works on both data layers (api.ts): a real
// issue holds every part itself; a demo issue keeps its vote, solutions and
// causes in sub-contracts, and its backing in another.
//
// Nothing read here names a voter to the screen: an open vote's ballots, and the
// people who agreed that the problem matters, are counted
// (services/pathway/mandateRecord.ts), never listed.
import { contractRead, contractWrite } from '../api';
import type { IMethod } from '../interfaces';
import { resolveInitiativeStageContract } from './initiative';
import { ensureStagePart } from './stagePart';
import { getImpactAssessments, type ImpactAssessment } from '../../components/collaboration/flows/voting/approvalApi';
import { getRatification } from '../mandateRatification';
import type { MandateRatification } from '../demo/fixtures/mandate';
import type { Allocations } from '../pathway/ballotRule';
import type { RecordSolution } from '../pathway/mandateRecord';
import { secretCountOf, type SecretCount } from '../pathway/secretCount';
import { SECRET_BALLOT_PROPERTY } from './secretBallot';
import { issueCommentsOf, type IssueComment } from '../pathway/pledges';
import type { Step } from '../../types/pathway';

const STEPS: readonly string[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function read(serverUrl: string, publicKey: string, contractId: string, name: string): Promise<unknown> {
  return contractRead({ serverUrl, publicKey, contractId, method: { name, values: {} } as IMethod });
}

export interface MandateSources {
  /** The issue's step, or null when it says none this app knows. */
  stage: Step | null;
  /** The issue's properties (`vote_plan`, `stage_log`, `secret_ballot`, …). */
  properties: Record<string, string>;
  solutions: Record<string, RecordSolution>;
  results: Record<string, number>;
  allocations: Allocations;
  /** Points each voter had; null when not read. */
  credits: number | null;
  /** A secret vote: where its count stands ('unread' when its ballot did not answer). Null for an open vote. */
  secretCount: SecretCount | null;
  /** An open vote that ended at its kept closing time, with nobody ending it; null when that is not known. */
  byItself: boolean | null;
  /** Every comment of the issue, causes and pledges alike; null when they could not be read, [] when there is no discussion. */
  comments: IssueComment[] | null;
  /** Who agreed that the problem matters ('up'), to be counted and never listed; null when it could not be read. */
  seconders: string[] | null;
  assessments: ImpactAssessment[];
  ratification: MandateRatification | null;
}

function solutionOf(id: string, vote: unknown, board: unknown): RecordSolution {
  const v = isObj(vote) ? vote : {};
  const b = isObj(board) ? board : {};
  const text = typeof v.text === 'string' && v.text ? v.text : typeof b.text === 'string' ? b.text : '';
  const author = typeof b.author === 'string' ? b.author : typeof v.author === 'string' ? v.author : undefined;
  const time = b.timestamp ?? v.timestamp;
  const reviews = Array.isArray(b.expertReviews)
    ? b.expertReviews.filter(isObj).map((r) => ({ metrics: strings(r.metrics) }))
    : undefined;
  return {
    id,
    text,
    ...(author ? { author } : {}),
    ...(typeof time === 'number' || typeof time === 'string' ? { timestamp: time } : {}),
    ...(typeof b.causeId === 'string' && b.causeId ? { causeId: b.causeId } : {}),
    commitments: strings(b.commitments),
    metrics: strings(b.metrics),
    ...(reviews ? { expertReviews: reviews } : {}),
  };
}

const numbers = (v: unknown): Record<string, number> =>
  isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, n]) => typeof n === 'number' && Number.isFinite(n))) as Record<string, number> : {};

function allocationsOf(v: unknown): Allocations {
  if (!isObj(v)) return {};
  return Object.fromEntries(Object.entries(v).map(([voter, given]) => [voter, numbers(given)]));
}

/**
 * Everything the mandate's record is made from, read now. Throws when the issue, its vote or
 * its solutions cannot be read; the comments, the seconders, the assessments, the points and the targets are
 * read leniently (the record says less without them).
 */
export async function readMandateSources(serverUrl: string, publicKey: string, issueId: string): Promise<MandateSources> {
  const [voteRef, boardRef] = await Promise.all([
    resolveInitiativeStageContract(serverUrl, publicKey, issueId, 'voteContractId'),
    resolveInitiativeStageContract(serverUrl, publicKey, issueId, 'proposalsContractId'),
  ]);
  const vote = voteRef?.contractId ?? null;
  const board = boardRef?.contractId ?? null;
  const nothing = Promise.resolve(null);
  const [rawStage, rawProps, voteProposals, boardProposals, rawResults, rawAllocations, config] = await Promise.all([
    read(serverUrl, publicKey, issueId, 'get_stage'),
    read(serverUrl, publicKey, issueId, 'get_properties'),
    // A demo issue whose vote never opened has no vote of its own: nobody voted.
    vote ? read(serverUrl, publicKey, vote, 'get_proposals') : nothing,
    board ? read(serverUrl, publicKey, board, 'get_proposals') : nothing,
    vote ? read(serverUrl, publicKey, vote, 'get_results') : nothing,
    vote ? read(serverUrl, publicKey, vote, 'get_allocations') : nothing,
    vote ? read(serverUrl, publicKey, vote, 'get_config').catch(() => null) : nothing,
  ]);
  const [comments, seconders, assessments, ratification] = await Promise.all([
    readComments(serverUrl, publicKey, issueId),
    readSeconders(serverUrl, publicKey, issueId),
    board ? getImpactAssessments(serverUrl, publicKey, board).catch(() => [] as ImpactAssessment[]) : Promise.resolve([] as ImpactAssessment[]),
    getRatification(serverUrl, publicKey, issueId),
  ]);

  const votes = isObj(voteProposals) ? voteProposals : {};
  const boards = isObj(boardProposals) ? boardProposals : {};
  const ids = new Set([...Object.keys(votes), ...Object.keys(boards)]);
  const solutions = Object.fromEntries([...ids].map((id) => [id, solutionOf(id, votes[id], boards[id])]));
  const properties = isObj(rawProps)
    ? Object.fromEntries(Object.entries(rawProps).filter(([, v]) => typeof v === 'string')) as Record<string, string>
    : {};
  const credits = isObj(config) && typeof config.credits_per_voter === 'number' ? config.credits_per_voter : null;
  const secretCount = secretCountOf(config, !!properties[SECRET_BALLOT_PROPERTY]?.trim());
  return {
    stage: typeof rawStage === 'string' && STEPS.includes(rawStage) ? (rawStage as Step) : null,
    properties,
    solutions,
    // A secret vote's hearts and ballots come with its standing, from the same reading: a second read that
    // failed on its own would otherwise leave a counted vote with no ballots.
    results: secretCount ? secretCount.results : numbers(rawResults),
    allocations: secretCount
      ? Object.fromEntries(Array.from({ length: secretCount.cast ?? 0 }, (_, i) => [`ballot-${i + 1}`, {}]))
      : allocationsOf(rawAllocations),
    credits,
    secretCount,
    byItself: isObj(config) && typeof config.by_itself === 'boolean' ? config.by_itself : null,
    comments,
    seconders,
    assessments: Array.isArray(assessments) ? assessments : [],
    ratification,
  };
}

async function readComments(serverUrl: string, publicKey: string, issueId: string): Promise<IssueComment[] | null> {
  try {
    const ref = await resolveInitiativeStageContract(serverUrl, publicKey, issueId, 'discussionContractId');
    if (!ref) return [];
    return issueCommentsOf(await read(serverUrl, publicKey, ref.contractId, 'get_comments'));
  } catch {
    return null;
  }
}

async function readSeconders(serverUrl: string, publicKey: string, issueId: string): Promise<string[] | null> {
  try {
    const ref = await resolveInitiativeStageContract(serverUrl, publicKey, issueId, 'problemVoteContractId');
    // A demo issue whose problem nobody has answered has no such part.
    if (!ref) return [];
    const votes = await read(serverUrl, publicKey, ref.contractId, 'get_votes');
    return isObj(votes) ? Object.entries(votes).filter(([, vote]) => vote === 'up').map(([id]) => id) : null;
  } catch {
    return null;
  }
}

// ─── Agreeing with the result ──────────────────────────────────────────────
// A plain count of people (PLAN.md 2.3): each person agrees once, and everyone
// counts the same. The contract calls it a stake, and the write keeps its
// shape: `stake(1, '1y', country)`. Nothing here shows a duration or a strength.

export interface Backing {
  /** The reader agrees with the result. */
  mine: boolean;
  /** How many people agree. */
  count: number;
  /** People per country (a country code, or 'OTHER'). */
  byCountry: Record<string, number>;
}

/** The part that holds an issue's backing: the issue itself on a real one, null on a demo one that has none yet. */
async function backingPart(serverUrl: string, publicKey: string, issueId: string): Promise<string | null> {
  return (await resolveInitiativeStageContract(serverUrl, publicKey, issueId, 'convictionContractId'))?.contractId ?? null;
}

/** Who agrees with an issue's result. A demo issue with no backing part yet: nobody, and reading never makes one. */
export async function readBacking(serverUrl: string, publicKey: string, issueId: string): Promise<Backing> {
  const part = await backingPart(serverUrl, publicKey, issueId);
  if (!part) return { mine: false, count: 0, byCountry: {} };
  const [mine, stakes] = await Promise.all([
    read(serverUrl, publicKey, part, 'get_my_stake'),
    read(serverUrl, publicKey, part, 'get_stakes'),
  ]);
  const list = isObj(stakes) ? Object.values(stakes).filter(isObj) : [];
  const byCountry: Record<string, number> = {};
  for (const s of list) {
    const country = typeof s.country === 'string' && s.country ? s.country : 'OTHER';
    byCountry[country] = (byCountry[country] ?? 0) + 1;
  }
  return { mine: isObj(mine), count: list.length, byCountry };
}

function refusedOrDone(result: unknown): void {
  // The demo layer answers a refusal instead of throwing.
  if (isObj(result) && typeof result.error === 'string') throw new Error(result.error);
}

/** Agrees with an issue's result: once per person, the same for everyone. */
export async function backMandate(serverUrl: string, publicKey: string, issueId: string, country: string): Promise<void> {
  const contractId = await ensureStagePart(serverUrl, publicKey, issueId, 'convictionContractId');
  refusedOrDone(await contractWrite({
    serverUrl, publicKey, contractId,
    method: { name: 'stake', values: { amount: 1, duration: '1y', country } } as IMethod,
  }));
}

/** Takes the reader's agreement away. */
export async function stopBackingMandate(serverUrl: string, publicKey: string, issueId: string): Promise<void> {
  const contractId = await backingPart(serverUrl, publicKey, issueId);
  // No part: nobody agrees, so there is nothing to take away.
  if (!contractId) return;
  refusedOrDone(await contractWrite({
    serverUrl, publicKey, contractId,
    method: { name: 'withdraw_stake', values: {} } as IMethod,
  }));
}
