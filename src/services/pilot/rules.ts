// The pilot round's rules as pure functions (docs/PILOT.md): no network, no
// storage, no clock but the one passed in. The real layer, the demo layer, the
// screens, the public page and the research tool all read the round through
// these, so the rules cannot drift apart.
//
// THE TEXT A LABEL IS MADE FROM. A ballot label holds a hash of a draft's text,
// so writing, labelling and checking must agree to the byte. One place cleans a
// text, `cleanDraftText`, and it runs when a text is written (`joinDraftText`)
// and when a stored text is read (`splitDraftText`):
//   - Unicode NFC (an é typed as one character or as two is the same text);
//     half characters (lone surrogates) become U+FFFD;
//   - every line break is \n;
//   - the title is one line, runs of spaces are one space; both parts are
//     trimmed at their ends. Spaces inside the body stay as typed.
// Labels never clean. `textHash`, `labelFor` and `checkLabel` take the title and
// body exactly as given, joined by an empty line, so a published text that
// differs by one character or one space at its end does not match its label.
// So: build every Draft and every published text with `splitDraftText`, and
// pass its title and body on unchanged.
//
// Runs under Node's test runner as is: relative imports carry `.ts`.
import { sha256 } from '@noble/hashes/sha2.js';
import { regionOf } from '../../utils/regions.ts';
import { httpsLink, parseIsoTime } from './moments.ts';
import type {
  Agreement, BallotKind, CreditChoice, Draft, DraftText, MethodResult, Moment, PlaceCount, PublishedCredit, Round, RoundPhase,
  RoundResult, RoundSettings, TwoBallotState,
} from './types.ts';

// ─── Draft text ─────────────────────────────────────────────────────────────

/** Longest title, counted like an input's `maxlength` (UTF-16 units); the rest of `textLimit` is the body's. */
export const TITLE_LIMIT = 120;

/** The one place a draft's text is cleaned (top of this file). Cleaning twice changes nothing. */
export function cleanDraftText(text: DraftText): DraftText {
  const clean = (part: string) => part.replace(/\p{Surrogate}/gu, '\uFFFD').replace(/\r\n?/g, '\n').normalize('NFC');
  return { title: clean(text.title).replace(/\s+/g, ' ').trim(), body: clean(text.body).trim() };
}

/** Title, an empty line, body; exactly as given. */
const storedForm = ({ title, body }: DraftText): string => (body ? `${title}\n\n${body}` : title);

/** What is written to the contract for a draft: the cleaned title, an empty line, the cleaned body. */
export function joinDraftText(text: DraftText): string {
  return storedForm(cleanDraftText(text));
}

/** The stored text's first line is the title; what follows the first line break is the body. Both cleaned. */
export function splitDraftText(stored: string): DraftText {
  const text = stored.replace(/\r\n?/g, '\n').trim();
  const at = text.indexOf('\n');
  return cleanDraftText(at < 0 ? { title: text, body: '' } : { title: text.slice(0, at), body: text.slice(at + 1) });
}

/** Why a draft cannot be saved, or null. Screens turn the code into words. Measured on the text as it will be stored. */
export function draftProblem(text: DraftText, settings: Pick<RoundSettings, 'textLimit'>): 'no-title' | 'title-too-long' | 'no-body' | 'too-long' | null {
  const { title, body } = cleanDraftText(text);
  if (!title) return 'no-title';
  if (title.length > TITLE_LIMIT) return 'title-too-long';
  if (!body) return 'no-body';
  if (storedForm({ title, body }).length > settings.textLimit) return 'too-long';
  return null;
}

// ─── Revisions (decision 4) ─────────────────────────────────────────────────

const REPLACES = /^replaces:([1-9]\d{0,14})$/;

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
 * Works out the revision chains. A `replaces` mark counts only when it names
 * an earlier proposal (a lower id) by the same author; any other mark (someone
 * else's draft, a missing id, itself, a later one) is ignored and the proposal
 * stands as a draft of its own. As a mark only ever points back, there are no
 * cycles.
 *
 * Two revisions of the same draft (two tabs, or a page that was out of date):
 * the later one takes its place at the end of the chain, so the newest writing
 * is current and one draft never becomes two. `replaces` is then the proposal
 * before it in the chain, which may be newer than the one its mark names.
 *
 * Read in id order, so every device sees the same chains whatever order the
 * proposals came in. Co-signatures stay with the exact proposal they were given to.
 */
export function linkRevisions(proposals: UnlinkedDraft[]): Draft[] {
  const sorted = [...proposals].sort((a, b) => a.id - b.id);
  const byId = new Map<number, Draft>();
  const newest = new Map<number, Draft>(); // by rootId
  for (const p of sorted) {
    const marked = p.replaces === null ? undefined : byId.get(p.replaces);
    const before = marked && sameAgent(marked.author, p.author) ? newest.get(marked.rootId) : undefined;
    const draft: Draft = {
      ...p,
      replaces: before ? before.id : null,
      rootId: before ? before.rootId : p.id,
      revision: before ? before.revision + 1 : 1,
    };
    byId.set(p.id, draft);
    newest.set(draft.rootId, draft);
  }
  return sorted.map((p) => byId.get(p.id) as Draft);
}

/** The live drafts: the newest revision of every chain, in the order of first writing. */
export function currentDrafts(drafts: Draft[]): Draft[] {
  const newest = new Map<number, Draft>();
  for (const d of drafts) {
    const known = newest.get(d.rootId);
    if (!known || d.id > known.id) newest.set(d.rootId, d);
  }
  return [...newest.values()].sort((a, b) => a.rootId - b.rootId);
}

/** A person's live drafts. */
export function draftsOf(drafts: Draft[], agent: string): Draft[] {
  return currentDrafts(drafts).filter((d) => sameAgent(d.author, agent));
}

/** Whether a person may start another draft (revising one they have is always allowed). */
export function mayAddDraft(drafts: Draft[], agent: string, settings: Pick<RoundSettings, 'maxDraftsPerPerson'>): boolean {
  return draftsOf(drafts, agent).length < settings.maxDraftsPerPerson;
}

/** Co-signers of a draft other than its author, each person once. */
export function cosignersBesidesAuthor(draft: Draft): number {
  const people = new Set(draft.cosigners.map((s) => s.agent.toLowerCase()));
  people.delete(draft.author.toLowerCase());
  people.delete('');
  return people.size;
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

const LABEL = /^([1-9]\d{0,14}):([0-9a-f]{20})$/;
const encoder = new TextEncoder();

/** The first 20 hex digits of the SHA-256 of a draft's text, exactly as given (top of this file). */
export function textHash(text: DraftText): string {
  const digest = sha256(encoder.encode(storedForm(text)));
  return Array.from(digest.slice(0, 10), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A poll's label for a draft: `<proposal id>:<hash of its text>`. At most 36 bytes; the contract allows 64. */
export function labelFor(draft: Pick<Draft, 'id' | 'title' | 'body'>): string {
  return `${draft.id}:${textHash(draft)}`;
}

/** The draft id a label names, or null when it is not a pilot label. */
export function draftIdOfLabel(label: string): number | null {
  const found = LABEL.exec(label);
  return found ? Number(found[1]) : null;
}

/**
 * Whether a text is the one a label was made for, to the character. Give the
 * draft's `id` as well when it is known: the same text under another draft's
 * number is then refused too. A title with a line break is refused, because it
 * could move the line between title and body without changing the hash.
 */
export function checkLabel(label: string, text: DraftText & { id?: number }): boolean {
  const found = LABEL.exec(label);
  if (!found || /[\r\n]/.test(text.title)) return false;
  if (text.id !== undefined && Number(found[1]) !== text.id) return false;
  return found[2] === textHash(text);
}

// ─── Phase ──────────────────────────────────────────────────────────────────

/**
 * Where the round stands for a device that holds the two polls' state.
 *
 * What to trust: the ledger, never the phone's clock alone. The closing time
 * is the ledger's (`closesAt`), and the organizer's node decides by its own
 * clock whether a ballot is in time. `status` (`closed`, `counted`) therefore
 * always wins over `now`. `now` only says what an `open` status read some time
 * ago has probably become, and a phone's clock can be minutes off:
 * - slow: the page still says "voting" just after the close. A ballot sent then
 *   is refused, so the vote screen must be ready for that answer.
 * - fast: the page says "counting" while the vote is still open. So at the
 *   change from voting to counting a screen reads the ballots again
 *   (`reloadBallots`) and keeps what the person had chosen.
 * Nothing irreversible may hang on this function.
 *
 * A record does not end a vote. The organizer writes `pilot_record` and could
 * do so at any time, so while the polls this device reads are `open` it counts
 * for nothing: the phase is `voting` until the close and `counting` after it,
 * where the screens read the ballots again.
 */
export function phaseOf(round: Pick<Round, 'phase' | 'record'>, ballots: TwoBallotState | null, now: number): RoundPhase {
  // A record is only published after the count: one that is there while the polls are open says nothing.
  if (round.record && ballots?.status !== 'open') return 'result';
  // No ballot read, or none this device can use: the issue's own word. `none` may be older than the ballot link.
  if (!ballots || ballots.status === 'unusable' || ballots.status === 'none') return round.phase;
  if (ballots.status === 'counted') return 'result';
  if (ballots.status === 'closed') return 'counting';
  const closesAt = Math.max(ballots.approval?.closesAt ?? 0, ballots.quadratic?.closesAt ?? 0);
  return now < closesAt ? 'voting' : 'counting';
}

/**
 * Why a member cannot choose now how they are named, as an error code, or null
 * when they can: from the close of voting until the record is published
 * (docs/PILOT.md, decision 18). Not while voting is open: a choice is a signed
 * comment with a time that every member's app receives, and one made just after
 * a ballot arrived would point at the person who sent it. Screens and services
 * ask the same question.
 */
export function creditProblem(phase: RoundPhase, published: boolean): 'already-published' | 'voting-not-closed' | null {
  if (published) return 'already-published';
  return phase === 'writing' || phase === 'voting' ? 'voting-not-closed' : null;
}

// ─── When an open page reads again ──────────────────────────────────────────
// The same for every member: these take the phase and nothing about the person
// (not a receipt, not whether their ballot is due), because the organizer's
// node sees each read. Keep it so.

/** How often an open round page reads the round again while it is looked at, in milliseconds. */
export const ROUND_READ_MS = 60_000;

/** How often it also reads the two polls, in milliseconds: only between the close and the result. Null for never. */
export const pollReadMs = (phase: RoundPhase): number | null => (phase === 'counting' ? 25_000 : null);

// ─── Counting ───────────────────────────────────────────────────────────────

/** One method's result from totals in ballot order. `draftIds` must be in ballot order too: it settles ties. */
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

/**
 * The winner under one method, with the tie rule (decision 7): the other
 * method's totals, then the earlier draft. "Earlier" is ballot order (a
 * chain's first writing), not the lower id. `brokenBy` names the last rule
 * that was needed: `earlier` also when the other method narrowed the tie but
 * did not settle it. The rule holds for a tie at zero as well: with ballots
 * counted and no draft approved, the earliest draft wins, and `tie` says so.
 */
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

/**
 * How the two methods compare. `sameWinner` answers "would the round have
 * ended the same had the other method decided", each under the tie rule; so a
 * method that gave every draft the same total agrees by the rule alone
 * (`rankCorrelation` is null then: do not call that agreement). The top threes
 * are cut in ballot order when totals are equal.
 */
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
    if (!known.has(Number(id)) || String(Number(id)) !== id) return 'unknown-draft';
    if (!Number.isInteger(v) || v < 0) return 'not-whole';
  }
  // Written this way round so that a cost or a budget that is not a number is refused too.
  return quadraticCost(votes) <= credits ? null : 'over-budget';
}

// ─── Places ─────────────────────────────────────────────────────────────────

/** The smallest group shown by country (or by region) on any page. */
export const SMALLEST_PLACE_GROUP = 3;

/** `regionOf` with the one country its table leaves out (South Africa). Drop this once regions.ts has it. */
const regionFor = (code: string): string => (code === 'ZA' ? 'africa' : regionOf(code));

/**
 * People by place, with no count under `smallest` (three) anywhere. A country
 * with fewer people is counted in its region; a region that then has fewer is
 * counted as `other` ("elsewhere"), with empty and unknown countries. When
 * `other` itself would be too small, the smallest group shown joins it, so
 * that nobody is left out of the sum (a missing one or two could be worked out
 * from the number of members). With fewer than `smallest` people in all the
 * answer is empty. Largest first, countries before regions of the same size,
 * `other` last.
 */
export function placeCounts(countries: string[], smallest = SMALLEST_PLACE_GROUP): PlaceCount[] {
  const byCountry = new Map<string, number>();
  let other = 0;
  for (const c of countries) {
    const code = (c || '').trim().toUpperCase();
    if (regionFor(code) === 'other') other += 1;
    else byCountry.set(code, (byCountry.get(code) ?? 0) + 1);
  }
  const out: PlaceCount[] = [];
  const byRegion = new Map<string, number>();
  for (const [code, count] of byCountry) {
    if (count >= smallest) out.push({ kind: 'country', code, count });
    else byRegion.set(regionFor(code), (byRegion.get(regionFor(code)) ?? 0) + count);
  }
  for (const [code, count] of byRegion) {
    if (count >= smallest) out.push({ kind: 'region', code, count });
    else other += count;
  }
  const kind = (p: PlaceCount) => (p.kind === 'country' ? 0 : 1);
  out.sort((a, b) => b.count - a.count || kind(a) - kind(b) || (a.code < b.code ? -1 : 1));
  while (other > 0 && other < smallest) {
    const joins = out.pop();
    if (!joins) return [];
    other += joins.count;
  }
  if (other > 0) out.push({ kind: 'region', code: 'other', count: other });
  return out;
}

/**
 * Whether a person wrote or co-signed the draft that was chosen: only they
 * "helped write" the result. A co-signature counts on the chosen text itself,
 * not on a version before it. Nobody did when no draft was chosen. (Not the
 * published record's `wrote`, which says who wrote any draft on the ballot.)
 */
export function wroteChosen(drafts: Draft[], chosenId: number | null | undefined, agent: string | null | undefined): boolean {
  const chosen = drafts.find((d) => d.id === chosenId);
  return !!chosen && (sameAgent(chosen.author, agent) || chosen.cosigners.some((c) => sameAgent(c.agent, agent)));
}

/**
 * Whether a page can tell a person that they took part: this device holds a
 * ballot of theirs, or they wrote or co-signed a draft (any version). False
 * means only that the page does not know of it: they may have voted on another
 * device or said something in the discussion. So say nothing then, neither
 * that they took part nor that they did not.
 */
export function knownTookPart(ballots: Pick<TwoBallotState, 'approval' | 'quadratic'> | null, agent: string | null | undefined, drafts: Draft[] = []): boolean {
  return !!(ballots?.approval?.myReceipt ?? ballots?.quadratic?.myReceipt)
    || drafts.some((d) => sameAgent(d.author, agent) || d.cosigners.some((c) => sameAgent(c.agent, agent)));
}

// ─── Credits ────────────────────────────────────────────────────────────────

/** One member, as the credits are made from. */
export interface CreditInput {
  /** The name on their profile. */
  name: string;
  /** Their first name, when the profile keeps it apart; else the name's first word. */
  first?: string;
  /** Alpha-2, or empty. */
  country: string;
  /** Their newest choice; none yet is `undefined` and is not listed. */
  choice: CreditChoice | undefined;
  /** Whether they wrote or revised a draft on the ballot. */
  wrote: boolean;
}

/**
 * The names on a published result, one rule for the real record, the sample
 * round and every preview. Pass every member, also those who are not listed.
 * - `full`, `first`: the name and the country, as the person asked.
 * - `country`: no name. The place is the one the members' count
 *   (`placeCounts`) shows for that person: their country when at least three
 *   members share it, else their region when that is shown, else no place. A
 *   lone member from a country is not pointed at by a line of their own.
 * - A person with no name on their profile is listed like `country`.
 * - `none`, or no choice: not listed, counted in `unlisted`.
 * Sorted by who wrote, then name, never in joining order, which would tell
 * who the unnamed are.
 */
export function publishedCredits(people: CreditInput[]): { credits: PublishedCredit[]; unlisted: number } {
  const places = placeCounts(people.map((p) => p.country));
  const shown = (kind: PlaceCount['kind'], code: string) => places.some((p) => p.kind === kind && p.code === code);
  const credits = people.flatMap((p): PublishedCredit[] => {
    const choice = p.choice ?? 'none';
    if (choice === 'none') return [];
    const code = (p.country || '').trim().toUpperCase();
    const name = choice === 'country' ? '' : (choice === 'first' ? p.first ?? p.name.trim().split(/\s+/)[0] ?? '' : p.name).trim();
    if (name) return [{ name, country: regionFor(code) === 'other' ? null : code, region: null, wrote: p.wrote }];
    const country = shown('country', code) ? code : null;
    const region = !country && regionFor(code) !== 'other' && shown('region', regionFor(code)) ? regionFor(code) : null;
    return [{ name: null, country, region, wrote: p.wrote }];
  });
  const order = (c: PublishedCredit) => `${c.wrote ? 0 : 1}${c.name === null ? 1 : 0}${c.name ?? c.country ?? c.region ?? '~'}`;
  credits.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
  return { credits, unlisted: people.length - credits.length };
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
    research: { consentVersion: '', surveyVersion: 'draft-2', handover: '' },
  };
}

/** The range of each number in a round's settings. A whole number outside it is moved to the nearer end. */
export const SETTING_LIMITS = {
  credits: [10, 1000],
  minCosigners: [0, 5],
  maxDraftsPerPerson: [1, 5],
  textLimit: [200, 10_000],
} as const;

const MOST_MOMENTS = 12;
/** Longest stored settings; far above what twelve moments with full links need. */
const STORED_LIMIT = 20_000;

/** A short word such as a version or a moment's key; empty when it is not one. */
const shortWord = (v: unknown): string => {
  const word = typeof v === 'string' ? v.replace(/\p{Cc}+/gu, ' ').trim() : '';
  return word.length <= 60 ? word : '';
};

function readMoments(value: unknown): Moment[] {
  if (!Array.isArray(value)) return [];
  const moments: Moment[] = [];
  for (const m of value as (Partial<Moment> | null)[]) {
    const key = shortWord(m?.key);
    if (!m || !key || typeof m.at !== 'string' || parseIsoTime(m.at) === null) continue;
    const moment: Moment = { key, at: m.at };
    if (typeof m.minutes === 'number' && Number.isInteger(m.minutes)) moment.minutes = Math.min(Math.max(m.minutes, 5), 480);
    const link = httpsLink(m.link);
    if (link) moment.link = link;
    moments.push(moment);
  }
  return moments.slice(0, MOST_MOMENTS);
}

/** The settings, or in plain English what is wrong with them. */
function readSettings(stored: unknown): RoundSettings | string {
  let value: unknown = stored;
  if (typeof stored === 'string') {
    if (stored.length > STORED_LIMIT) return 'the settings are too long';
    try { value = JSON.parse(stored); } catch { return 'the settings are not JSON'; }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'the settings are not an object';
  const s = value as Record<keyof RoundSettings, unknown>;
  if (s.v !== 1) return 'v is not 1: another version of the app made this round';
  if (s.decides !== 'approval' && s.decides !== 'quadratic') return 'decides is neither approval nor quadratic';
  const joinBy = parseIsoTime(s.joinBy);
  const voteCloses = parseIsoTime(s.voteCloses);
  if (joinBy === null) return 'joinBy is not an ISO date and time with its zone';
  if (voteCloses === null) return 'voteCloses is not an ISO date and time with its zone';
  if (joinBy >= voteCloses) return 'joinBy is not before voteCloses';
  const settings = defaultSettings(s.joinBy as string, s.voteCloses as string);
  settings.decides = s.decides;
  for (const key of Object.keys(SETTING_LIMITS) as (keyof typeof SETTING_LIMITS)[]) {
    const given = s[key];
    if (given === undefined) continue; // left out: the default
    if (typeof given !== 'number' || !Number.isInteger(given)) return `${key} is not a whole number`;
    const [least, most] = SETTING_LIMITS[key];
    settings[key] = Math.min(Math.max(given, least), most);
  }
  settings.moments = readMoments(s.moments);
  const research = (s.research ?? {}) as Record<string, unknown>;
  settings.research = {
    consentVersion: shortWord(research.consentVersion),
    surveyVersion: shortWord(research.surveyVersion) || settings.research.surveyVersion,
    handover: httpsLink(research.handover),
  };
  return settings;
}

/**
 * Reads `pilot_round` as stored; null when it is not a round this build
 * understands (`settingsProblem` says why). What decides the round is never
 * guessed: a wrong version, method, date or number refuses the whole. A number
 * out of range is moved into it, a left-out one is the default. What only
 * helps is dropped alone when it is wrong: a moment without a valid time, a
 * link that is not https, a research field. A consent version that cannot be
 * read is empty, which keeps research off.
 */
export function parseSettings(stored: unknown): RoundSettings | null {
  const read = readSettings(stored);
  return typeof read === 'string' ? null : read;
}

/** Why settings cannot be read, in plain English for a log or a form's check before saving; null when they can. */
export function settingsProblem(stored: unknown): string | null {
  const read = readSettings(stored);
  return typeof read === 'string' ? read : null;
}

// ─── Small things ───────────────────────────────────────────────────────────

/** Agent ids compare without regard to case (they are checksummed addresses). */
export function sameAgent(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}
