// The pilot round's rules as pure functions (docs/PILOT.md): no network, no
// storage, no clock but the one passed in. The real layer, the demo layer, the
// screens, the public page and the research tool all read the round through
// these, so the rules cannot drift apart.
//
// Runs under Node's test runner as is: relative imports carry `.ts`.
import { sha256 } from '@noble/hashes/sha2.js';
import { regionOf } from '../../utils/regions.ts';
import type {
  Agreement, BallotKind, Draft, DraftText, MethodResult, PlaceCount, Round, RoundPhase, RoundResult, RoundSettings,
  TwoBallotState,
} from './types.ts';

// ─── Draft text ─────────────────────────────────────────────────────────────

/** Longest title, in characters; the rest of `textLimit` is the body's. */
export const TITLE_LIMIT = 120;

/** A draft is stored as its title, an empty line, then its body. */
export function joinDraftText(text: DraftText): string {
  const title = text.title.replace(/\s+/g, ' ').trim();
  const body = text.body.replace(/\r\n?/g, '\n').trim();
  return body ? `${title}\n\n${body}` : title;
}

/** The stored text's first line is the title; what follows the first line break is the body. */
export function splitDraftText(stored: string): DraftText {
  const text = stored.replace(/\r\n?/g, '\n').trim();
  const at = text.indexOf('\n');
  if (at < 0) return { title: text, body: '' };
  return { title: text.slice(0, at).trim(), body: text.slice(at + 1).trim() };
}

/** Why a draft cannot be saved, or null. Screens turn the code into words. */
export function draftProblem(text: DraftText, settings: Pick<RoundSettings, 'textLimit'>): 'no-title' | 'title-too-long' | 'no-body' | 'too-long' | null {
  const title = text.title.trim();
  if (!title) return 'no-title';
  if (title.length > TITLE_LIMIT) return 'title-too-long';
  if (!text.body.trim()) return 'no-body';
  if (joinDraftText(text).length > settings.textLimit) return 'too-long';
  return null;
}

// ─── Revisions (decision 4) ─────────────────────────────────────────────────

const REPLACES = /^replaces:(\d+)$/;

/** What a revision writes in the proposal's `sources` field. */
export const replacesMark = (draftId: number): string => `replaces:${draftId}`;

/** The id a `sources` field says it replaces, or null. */
export function replacesIn(sources: string | undefined | null): number | null {
  const found = REPLACES.exec((sources ?? '').trim());
  return found ? Number(found[1]) : null;
}

/** A proposal as read from the contract, before revision chains are worked out. */
export type UnlinkedDraft = Omit<Draft, 'rootId' | 'revision' | 'replaces'> & { replaces: number | null };

/**
 * Works out the revision chains. A `replaces` counts only when it names an
 * earlier proposal by the same author that is still the newest of its chain;
 * otherwise the proposal stands as a draft of its own. Processed in id order,
 * so every device reads the same chains.
 */
export function linkRevisions(proposals: UnlinkedDraft[]): Draft[] {
  const sorted = [...proposals].sort((a, b) => a.id - b.id);
  const byId = new Map<number, Draft>();
  const replaced = new Set<number>();
  for (const p of sorted) {
    const target = p.replaces === null ? undefined : byId.get(p.replaces);
    const counts = !!target && target.id < p.id && sameAgent(target.author, p.author) && !replaced.has(target.id);
    if (counts) replaced.add(target.id);
    byId.set(p.id, {
      ...p,
      replaces: counts ? target.id : null,
      rootId: counts ? target.rootId : p.id,
      revision: counts ? target.revision + 1 : 1,
    });
  }
  return sorted.map((p) => byId.get(p.id) as Draft);
}

/** The live drafts: the newest revision of every chain, in the order of first writing. */
export function currentDrafts(drafts: Draft[]): Draft[] {
  const replaced = new Set(drafts.map((d) => d.replaces).filter((id): id is number => id !== null));
  return drafts.filter((d) => !replaced.has(d.id)).sort((a, b) => a.rootId - b.rootId);
}

/** A person's live drafts. */
export function draftsOf(drafts: Draft[], agent: string): Draft[] {
  return currentDrafts(drafts).filter((d) => sameAgent(d.author, agent));
}

/** Whether a person may start another draft (revising one they have is always allowed). */
export function mayAddDraft(drafts: Draft[], agent: string, settings: Pick<RoundSettings, 'maxDraftsPerPerson'>): boolean {
  return draftsOf(drafts, agent).length < settings.maxDraftsPerPerson;
}

/** Co-signers of a draft other than its author. */
export function cosignersBesidesAuthor(draft: Draft): number {
  return draft.cosigners.filter((s) => !sameAgent(s.agent, draft.author)).length;
}

// ─── The ballot list (decision 5) ───────────────────────────────────────────

/** Whether a live draft meets the rule for the ballot. */
export function reachesBallot(draft: Draft, settings: Pick<RoundSettings, 'minCosigners'>): boolean {
  return cosignersBesidesAuthor(draft) >= settings.minCosigners;
}

/** The ballot list: every live draft with enough co-signers, in the order of first writing. */
export function ballotList(drafts: Draft[], settings: Pick<RoundSettings, 'minCosigners'>): Draft[] {
  return currentDrafts(drafts).filter((d) => reachesBallot(d, settings));
}

// ─── Labels ─────────────────────────────────────────────────────────────────

const LABEL = /^(\d+):([0-9a-f]{20})$/;
const encoder = new TextEncoder();

/** The first 20 hex digits of the SHA-256 of a draft's stored text. */
export function textHash(text: DraftText): string {
  const digest = sha256(encoder.encode(joinDraftText(text)));
  return Array.from(digest.slice(0, 10), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A poll's label for a draft: `<proposal id>:<hash of its text>`. */
export function labelFor(draft: Pick<Draft, 'id' | 'title' | 'body'>): string {
  return `${draft.id}:${textHash(draft)}`;
}

/** The draft id a label names, or null when it is not a pilot label. */
export function draftIdOfLabel(label: string): number | null {
  const found = LABEL.exec(label);
  return found ? Number(found[1]) : null;
}

/** Whether a text is the one a label was made for. */
export function checkLabel(label: string, text: DraftText): boolean {
  const found = LABEL.exec(label);
  return !!found && found[2] === textHash(text);
}

// ─── Phase ──────────────────────────────────────────────────────────────────

/** Where the round stands for a device that holds the two polls' state. */
export function phaseOf(round: Pick<Round, 'phase' | 'record'>, ballots: TwoBallotState | null, now: number): RoundPhase {
  if (!ballots || ballots.status === 'unusable') return round.phase;
  if (ballots.status === 'none') return 'writing';
  if (ballots.status === 'counted') return 'result';
  const closesAt = Math.max(ballots.approval?.closesAt ?? 0, ballots.quadratic?.closesAt ?? 0);
  if (ballots.status === 'open' && now < closesAt) return 'voting';
  return 'counting';
}

// ─── Counting ───────────────────────────────────────────────────────────────

/** One method's result from totals in ballot order. */
export function methodResult(
  kind: BallotKind,
  draftIds: number[],
  totalsInOrder: number[],
  ballots: { cast: number; counted: number; spoiled: number },
): MethodResult {
  const totals: Record<number, number> = {};
  draftIds.forEach((id, i) => { totals[id] = totalsInOrder[i] ?? 0; });
  // A stable sort keeps ballot order among equal totals.
  const order = [...draftIds].sort((a, b) => totals[b] - totals[a]);
  const rank: Record<number, number> = {};
  order.forEach((id, i) => {
    const previous = order[i - 1];
    rank[id] = i > 0 && totals[previous] === totals[id] ? rank[previous] : i + 1;
  });
  return { kind, totals, order, rank, ...ballots };
}

/** The winner under one method, with the tie rule (decision 7): the other method's totals, then the earlier draft. */
function winnerUnder(first: MethodResult, other: MethodResult | null): { winner: number | null; tied: number[]; brokenBy: RoundResult['tie']['brokenBy'] } {
  if (first.counted === 0 || first.order.length === 0) return { winner: null, tied: [], brokenBy: 'none' };
  const top = first.totals[first.order[0]];
  const tied = first.order.filter((id) => first.totals[id] === top);
  if (tied.length === 1) return { winner: tied[0], tied: [], brokenBy: 'none' };
  if (other && other.counted > 0) {
    const best = Math.max(...tied.map((id) => other.totals[id] ?? 0));
    const still = tied.filter((id) => (other.totals[id] ?? 0) === best);
    if (still.length === 1) return { winner: still[0], tied, brokenBy: 'comparison' };
    // `tied` is in ballot order, so the first is the earlier draft.
    return { winner: still[0], tied, brokenBy: 'earlier' };
  }
  return { winner: tied[0], tied, brokenBy: 'earlier' };
}

/**
 * Kendall's tau-b between two sets of totals over the same drafts: 1 when both
 * methods order every pair alike, -1 when every pair is reversed. Null with
 * fewer than two drafts or when either method gives every draft the same total.
 */
export function rankCorrelation(a: Record<number, number>, b: Record<number, number>, draftIds: number[]): number | null {
  let concordant = 0, discordant = 0, tiedA = 0, tiedB = 0;
  for (let i = 0; i < draftIds.length; i++) {
    for (let j = i + 1; j < draftIds.length; j++) {
      const da = Math.sign((a[draftIds[i]] ?? 0) - (a[draftIds[j]] ?? 0));
      const db = Math.sign((b[draftIds[i]] ?? 0) - (b[draftIds[j]] ?? 0));
      if (da === 0 && db === 0) continue;
      if (da === 0) tiedA++;
      else if (db === 0) tiedB++;
      else if (da === db) concordant++;
      else discordant++;
    }
  }
  const denominator = Math.sqrt((concordant + discordant + tiedA) * (concordant + discordant + tiedB));
  if (draftIds.length < 2 || denominator === 0) return null;
  return (concordant - discordant) / denominator;
}

/** How the two methods compare. */
export function agreementOf(deciding: MethodResult, comparison: MethodResult): Agreement {
  const ids = deciding.order;
  const n = Math.min(3, ids.length);
  const topOther = new Set(comparison.order.slice(0, n));
  return {
    sameWinner: winnerUnder(deciding, comparison).winner === winnerUnder(comparison, deciding).winner,
    rankCorrelation: rankCorrelation(deciding.totals, comparison.totals, ids),
    top3Overlap: deciding.order.slice(0, n).filter((id) => topOther.has(id)).length,
  };
}

/** The round's result under its fixed rules. */
export function resultOf(deciding: MethodResult, comparison: MethodResult | null, eligible: number): RoundResult {
  const usable = comparison && comparison.counted > 0 ? comparison : null;
  const { winner, tied, brokenBy } = winnerUnder(deciding, usable);
  return {
    deciding,
    comparison: usable,
    winner,
    tie: { tied, brokenBy },
    agreement: usable && deciding.counted > 0 ? agreementOf(deciding, usable) : null,
    eligible,
  };
}

/** The cost in credits of a quadratic ballot: each vote count squared, summed. */
export function quadraticCost(votes: Record<number, number>): number {
  return Object.values(votes).reduce((sum, v) => sum + v * v, 0);
}

/** Why a quadratic ballot cannot be sent, or null. */
export function quadraticProblem(votes: Record<number, number>, credits: number, draftIds: number[]): 'unknown-draft' | 'not-whole' | 'over-budget' | null {
  const known = new Set(draftIds);
  for (const [id, v] of Object.entries(votes)) {
    if (!known.has(Number(id))) return 'unknown-draft';
    if (!Number.isInteger(v) || v < 0) return 'not-whole';
  }
  return quadraticCost(votes) > credits ? 'over-budget' : null;
}

// ─── Places ─────────────────────────────────────────────────────────────────

/** The smallest group shown by country (or by region) on any page. */
export const SMALLEST_PLACE_GROUP = 3;

/**
 * People by place. A country with fewer than three people is counted in its
 * region; a region that then has fewer than three is counted as `other`.
 * Largest first, countries before regions of the same size, `other` last.
 */
export function placeCounts(countries: string[], smallest = SMALLEST_PLACE_GROUP): PlaceCount[] {
  const byCountry = new Map<string, number>();
  for (const c of countries) {
    const code = (c || '').toUpperCase();
    byCountry.set(code, (byCountry.get(code) ?? 0) + 1);
  }
  const out: PlaceCount[] = [];
  const byRegion = new Map<string, number>();
  for (const [code, count] of byCountry) {
    if (code && count >= smallest) out.push({ kind: 'country', code, count });
    else {
      const region = regionOf(code || undefined);
      byRegion.set(region, (byRegion.get(region) ?? 0) + count);
    }
  }
  let other = 0;
  for (const [code, count] of byRegion) {
    if (code !== 'other' && count >= smallest) out.push({ kind: 'region', code, count });
    else other += count;
  }
  if (other > 0) out.push({ kind: 'region', code: 'other', count: other });
  const last = (p: PlaceCount) => (p.kind === 'region' && p.code === 'other' ? 1 : 0);
  const kind = (p: PlaceCount) => (p.kind === 'country' ? 0 : 1);
  return out.sort((a, b) => last(a) - last(b) || b.count - a.count || kind(a) - kind(b) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
}

// ─── Settings ───────────────────────────────────────────────────────────────

/** A round's default rules; the organizer sets the dates. */
export function defaultSettings(joinBy: string, voteCloses: string): RoundSettings {
  return {
    v: 1,
    decides: 'approval',
    credits: 100,
    minCosigners: 1,
    maxDraftsPerPerson: 2,
    textLimit: 2500,
    joinBy,
    voteCloses,
    moments: [],
    research: { consentVersion: '', surveyVersion: 'draft-1', handover: '' },
  };
}

/** Reads `pilot_round` as stored; null when it is not a round this build understands. */
export function parseSettings(stored: unknown): RoundSettings | null {
  let value: unknown = stored;
  if (typeof stored === 'string') {
    try { value = JSON.parse(stored); } catch { return null; }
  }
  if (!value || typeof value !== 'object') return null;
  const s = value as Partial<RoundSettings>;
  if (s.v !== 1 || (s.decides !== 'approval' && s.decides !== 'quadratic')) return null;
  if (typeof s.joinBy !== 'string' || typeof s.voteCloses !== 'string') return null;
  if (Number.isNaN(Date.parse(s.joinBy)) || Number.isNaN(Date.parse(s.voteCloses))) return null;
  const base = defaultSettings(s.joinBy, s.voteCloses);
  const whole = (v: unknown, fallback: number, least: number, most: number) =>
    typeof v === 'number' && Number.isInteger(v) && v >= least && v <= most ? v : fallback;
  return {
    v: 1,
    decides: s.decides,
    credits: whole(s.credits, base.credits, 1, 1_000_000),
    minCosigners: whole(s.minCosigners, base.minCosigners, 0, 1000),
    maxDraftsPerPerson: whole(s.maxDraftsPerPerson, base.maxDraftsPerPerson, 1, 20),
    textLimit: whole(s.textLimit, base.textLimit, 200, 20000),
    joinBy: s.joinBy,
    voteCloses: s.voteCloses,
    moments: Array.isArray(s.moments)
      ? s.moments.filter((m) => m && typeof m.key === 'string' && typeof m.at === 'string' && !Number.isNaN(Date.parse(m.at)))
      : [],
    research: {
      consentVersion: typeof s.research?.consentVersion === 'string' ? s.research.consentVersion : '',
      surveyVersion: typeof s.research?.surveyVersion === 'string' ? s.research.surveyVersion : base.research.surveyVersion,
      handover: typeof s.research?.handover === 'string' ? s.research.handover : '',
    },
  };
}

// ─── Small things ───────────────────────────────────────────────────────────

/** Agent ids compare without regard to case (they are checksummed addresses). */
export function sameAgent(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}
