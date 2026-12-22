// How the sample round's ballots are made: from a seeded model, never by hand.
// Each person has a fixed utility for each draft; both of their ballots follow
// from it. Pure and deterministic, so every browser and the dataset tool get
// the same round.
import type { BallotKind, MethodResult } from '../../pilot/types.ts';
import { methodResult } from '../../pilot/rules.ts';

/**
 * Why this seed: the search started at 2027 (the year of the round) and counts
 * up; the first seed whose two methods do not rank the drafts identically is
 * taken, so the comparison screen has something to show. Which draft or which
 * method comes out ahead played no part. The test repeats the search.
 */
export const FIRST_SEED = 2027;
export const SEED = 2027;

/** A number from 0 to 1 fixed by the seed and what it is for (FNV-1a, then one mulberry32 step). */
export function draw(seed: number, ...purpose: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const c of `${seed}/${purpose.join('/')}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  let t = (h + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A draft as the model sees it: a revision keeps the utility of its first version. */
export interface ModelDraft {
  id: number;
  rootId: number;
}

/** How much a person likes a draft, 0 to 1: a third shared appeal, two thirds their own taste. */
export function utility(seed: number, person: number, rootId: number): number {
  return draw(seed, 'appeal', rootId) / 3 + (draw(seed, 'taste', person, rootId) * 2) / 3;
}

/** Approves every draft above the person's own threshold. */
export function approvalBallot(seed: number, person: number, drafts: ModelDraft[]): number[] {
  const threshold = 0.4 + 0.25 * draw(seed, 'threshold', person);
  return drafts.filter((d) => utility(seed, person, d.rootId) > threshold).map((d) => d.id);
}

/**
 * Whole votes in proportion to utility, within the credits (a vote count costs
 * its square): each share rounded down, then one more vote at a time where the
 * share was cut most, while it can be paid.
 */
export function quadraticBallot(seed: number, person: number, drafts: ModelDraft[], credits: number): Record<number, number> {
  const likes = drafts.map((d) => utility(seed, person, d.rootId));
  const scale = Math.sqrt(credits) / Math.max(Math.hypot(...likes), Number.MIN_VALUE);
  const votes = likes.map((u) => Math.floor(u * scale));
  let left = credits - votes.reduce((sum, v) => sum + v * v, 0);
  const byCut = likes.map((u, i) => ({ i, cut: u * scale - votes[i] })).sort((a, b) => b.cut - a.cut || a.i - b.i);
  for (const { i } of byCut) {
    const cost = 2 * votes[i] + 1;
    if (cost > left) continue;
    votes[i] += 1;
    left -= cost;
  }
  return Object.fromEntries(drafts.map((d, i) => [d.id, votes[i]]));
}

/** One person's ballots; a method they did not send is null. */
export interface PersonBallots {
  approval: number[] | null;
  quadratic: Record<number, number> | null;
}

/** Counts one method over a set of ballots, through the round's own rules. */
export function count(kind: BallotKind, draftIds: number[], ballots: PersonBallots[]): MethodResult {
  const totals = draftIds.map(() => 0);
  let cast = 0;
  for (const b of ballots) {
    if (kind === 'approval' ? !b.approval : !b.quadratic) continue;
    cast += 1;
    draftIds.forEach((id, i) => {
      totals[i] += kind === 'approval' ? Number(b.approval?.includes(id)) : (b.quadratic?.[id] ?? 0);
    });
  }
  return methodResult(kind, draftIds, totals, { cast, counted: cast, spoiled: 0 });
}
