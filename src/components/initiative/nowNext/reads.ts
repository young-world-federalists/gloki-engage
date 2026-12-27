// What the issue box reads beyond the issue snapshot, and the one write it
// makes itself (the move). Everything goes through services/api.ts, so it
// follows the page's data layer: a real issue answers for every stage itself,
// a demo issue through its sub-contract per stage.
//
// Never a secret ballot: nothing here reads a poll, a roll or a receipt. A
// secret vote's numbers come from the page (BoxFacts), which already holds the
// ballot's own reading with its own rhythm.
import { contractRead, contractWrite } from '../../../services/api';
import type { IMethod } from '../../../services/interfaces';
import { resolveInitiativeStageContract } from '../../../services/contracts/initiative';
import { readBallotSources } from '../../../services/contracts/issuePlan';
import type { Allocations, Backings, RuleSolution } from '../../../services/pathway/ballotRule';
import { isPledgeCategory } from '../../../services/pathway/pledges';
import type { Step } from '../../../types/pathway';

type StageKey = 'problemVoteContractId' | 'discussionContractId' | 'proposalsContractId' | 'voteContractId';

/** The contract that holds a stage's part of the issue: the issue itself, or (demo) its sub-contract. */
async function partOf(serverUrl: string, publicKey: string, issueId: string, key: StageKey): Promise<string | null> {
  const part = await resolveInitiativeStageContract(serverUrl, publicKey, issueId, key);
  return part?.contractId ?? null;
}

function ask(serverUrl: string, publicKey: string, contractId: string, name: string, values: Record<string, unknown> = {}): Promise<unknown> {
  return contractRead({ serverUrl, publicKey, contractId, method: { name, values } as IMethod });
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** The reader's answer to the problem: seconded, not for them, or none. */
export async function readMySecond(serverUrl: string, publicKey: string, issueId: string): Promise<'up' | 'down' | null> {
  const contractId = await partOf(serverUrl, publicKey, issueId, 'problemVoteContractId');
  if (!contractId) return null;
  const vote = await ask(serverUrl, publicKey, contractId, 'get_my_vote');
  return vote === 'up' || vote === 'down' ? vote : null;
}

export interface CausesRead {
  /** Causes named (replies and deleted causes left out). */
  causes: number;
  /** Who added a cause or agreed with one (ids, lower case). */
  people: string[];
}

/** The issue's causes, counted. */
export async function readCauses(serverUrl: string, publicKey: string, issueId: string, withPeople = false): Promise<CausesRead | null> {
  const contractId = await partOf(serverUrl, publicKey, issueId, 'discussionContractId');
  if (!contractId) return null;
  const [rawComments, rawVotes] = await Promise.all([
    ask(serverUrl, publicKey, contractId, 'get_comments'),
    withPeople ? ask(serverUrl, publicKey, contractId, 'get_comment_votes') : Promise.resolve(null),
  ]);
  const list = rawComments && typeof rawComments === 'object' ? Object.values(rawComments as Record<string, unknown>) : [];
  const causes = list.filter(
    (c): c is Record<string, unknown> => isObj(c) && !c.deleted && !c.parentId && c.category !== 'ready' && !isPledgeCategory(c.category),
  );
  const ids = new Set(causes.map((c) => String(c.id)));
  const people = new Set(causes.map((c) => String(c.author ?? '').toLowerCase()).filter(Boolean));
  if (withPeople && rawVotes && typeof rawVotes === 'object') {
    for (const v of Object.values(rawVotes as Record<string, unknown>)) {
      if (isObj(v) && v.direction === 'up' && typeof v.voter === 'string' && ids.has(String(v.commentId))) people.add(v.voter.toLowerCase());
    }
  }
  return { causes: causes.length, people: [...people] };
}

export interface SolutionsRead {
  /** The contract the solutions are on. */
  contractId: string;
  solutions: RuleSolution[];
  backings: Backings;
}

/** The issue's solutions and their backings, as the ballot rule reads them. */
export async function readSolutions(serverUrl: string, publicKey: string, issueId: string): Promise<SolutionsRead | null> {
  const contractId = await partOf(serverUrl, publicKey, issueId, 'proposalsContractId');
  if (!contractId) return null;
  const { solutions, backings } = await readBallotSources(serverUrl, publicKey, contractId);
  return { contractId, solutions, backings };
}

/** Each solution's words, by id, to quote it ("“Clean the well”"). */
export async function readSolutionTexts(serverUrl: string, publicKey: string, contractId: string): Promise<Record<string, string>> {
  const raw = await ask(serverUrl, publicKey, contractId, 'get_proposals');
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, p] of Object.entries(raw as Record<string, unknown>)) {
    if (!isObj(p) || typeof p.text !== 'string') continue;
    out[String(p.id ?? key)] = p.text.replace(/\s+/g, ' ').trim();
  }
  return out;
}

/** The short words a confirmation quotes a solution by. */
export function shortWords(text: string, max = 60): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export interface OpenVoteRead {
  /** Each voter's credits per solution (an open vote only). */
  allocations: Allocations;
  /** The solutions' words on the vote's contract, when asked for. */
  labels: Record<string, string>;
}

/** An open vote's ballots. Never called for a secret vote. */
export async function readOpenVote(serverUrl: string, publicKey: string, issueId: string, withLabels = false): Promise<OpenVoteRead | null> {
  const contractId = await partOf(serverUrl, publicKey, issueId, 'voteContractId');
  if (!contractId) return null;
  const [raw, labels] = await Promise.all([
    ask(serverUrl, publicKey, contractId, 'get_allocations'),
    withLabels ? readSolutionTexts(serverUrl, publicKey, contractId) : Promise.resolve({}),
  ]);
  const allocations: Record<string, Record<string, number>> = {};
  if (isObj(raw)) {
    for (const [voter, given] of Object.entries(raw)) {
      if (!isObj(given)) continue;
      const credits: Record<string, number> = {};
      for (const [id, n] of Object.entries(given)) if (Number(n) > 0) credits[id] = Number(n);
      allocations[voter] = credits;
    }
  }
  return { allocations, labels };
}

/** Whether `agent` has sent a ballot in these allocations. */
export const hasVoted = (allocations: Allocations, agent: string | null): boolean =>
  !!agent && Object.keys(allocations).some((voter) => same(voter, agent));

/** Hearts per solution: the square roots of the credits, summed (as `get_results` counts). */
export function heartsOf(allocations: Allocations, onlyIds?: readonly string[]): Record<string, number> {
  const on = onlyIds ? new Set(onlyIds) : null;
  const totals: Record<string, number> = {};
  for (const given of Object.values(allocations)) {
    for (const [id, credits] of Object.entries(given ?? {})) {
      if (!(credits > 0) || (on && !on.has(id))) continue;
      totals[id] = (totals[id] ?? 0) + Math.sqrt(credits);
    }
  }
  return totals;
}

/** The solutions with the most hearts (two or more: a tie); empty when nobody gave any. */
export function leadersOf(hearts: Record<string, number>): string[] {
  const most = Math.max(0, ...Object.values(hearts));
  if (most <= 0) return [];
  // Hearts are sums of square roots: compare with a little room for rounding.
  return Object.entries(hearts).filter(([, n]) => Math.abs(n - most) < 1e-9).map(([id]) => id);
}

/**
 * Moves the issue to its next step (`set_stage`; the reader's node asks for
 * their passkey). Throws when it did not happen; the demo layer answers a
 * refusal instead of throwing.
 */
export async function moveIssue(serverUrl: string, publicKey: string, issueId: string, next: Step): Promise<void> {
  const result = await contractWrite({
    serverUrl,
    publicKey,
    contractId: issueId,
    method: { name: 'set_stage', values: { stage: next } } as IMethod,
  });
  if (isObj(result) && typeof result.error === 'string') throw new Error(result.error);
}

/**
 * Who said the problem matters to them, and who said it is not for them: 'up' or 'down' by id. A short
 * issue's Problem reads this in place of the reader's own answer (`readMySecond`): the starter is left out
 * of its count, which the tally alone cannot do. The same single request for every reader. A demo issue
 * whose part does not exist yet has no answers.
 */
export async function readSeconds(serverUrl: string, publicKey: string, issueId: string): Promise<Record<string, 'up' | 'down'>> {
  const contractId = await partOf(serverUrl, publicKey, issueId, 'problemVoteContractId');
  if (!contractId) return {};
  const raw = await ask(serverUrl, publicKey, contractId, 'get_votes');
  if (!isObj(raw)) throw new Error('Who said it matters could not be read');
  const out: Record<string, 'up' | 'down'> = {};
  for (const [id, vote] of Object.entries(raw)) if (vote === 'up' || vote === 'down') out[id] = vote;
  return out;
}
