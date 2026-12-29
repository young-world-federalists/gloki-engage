// The sample round as this browser keeps it (docs/PILOT.md; W3). One entry in
// localStorage, with its own version: raise VERSION when the seeded content
// changes shape, and every browser starts again from the seed. No network.
//
// Times are kept as round time (milliseconds since the kickoff call) and
// turned into dates on the way out, so a jump to another phase moves the whole
// round and every countdown and "2 days ago" stays right. The signed-in person
// is kept as VIEWER and swapped for their id on the way out; the signed-in
// identity itself is only read here, never written.
import { voteNow } from '../../pathway/voteClock.ts';
import { ballotList, defaultSettings, labelFor, linkRevisions, methodResult, resultOf, sameAgent } from '../../pilot/rules.ts';
import type {
  BallotKind, BallotLink, CreditChoice, Draft, MethodResult, RecordRef, RoundRef, RoundResult, RoundSettings, Signer,
} from '../../pilot/types.ts';
import { COMMENTS, PROPOSALS, ROUND_BRIEF, ROUND_TITLE } from './content.ts';
import { count, type PersonBallots } from './model.ts';
import { PEOPLE, VIEWER, keyOf, nameOf, personOf } from './people.ts';
import { ARRIVALS, EARLY_BALLOTS, SAMPLE_CREDITS, SAMPLE_DECIDES, SAMPLE_MIN_COSIGNERS, ballotsOf } from './sampleRound.ts';

/**
 * Where the presenter is in the sample round. Demo only: `voted` is the round
 * phase `voting`, and both `result` (counted, not published yet: people choose
 * how they are named) and `published` are the round phase `result`.
 */
export type DemoPhase = 'writing' | 'voting' | 'voted' | 'counting' | 'result' | 'published';
export const DEMO_PHASES: readonly DemoPhase[] = ['writing', 'voting', 'voted', 'counting', 'result', 'published'];

// ─── Addresses ──────────────────────────────────────────────────────────────

// A reserved name that can never resolve: nothing can be sent there by mistake.
const SERVER = 'https://sample.invalid';
/** Fixed, so the address says nothing about who is signed in; `Round.organizer` is the viewer. */
const ORGANIZER = 'demo-pilot-organizer';
export const DEMO_ROUND: RoundRef = { server: SERVER, agent: ORGANIZER, community: 'demo-pilot-ywf', round: 'demo-pilot-round' };
export const DEMO_RECORD: RecordRef = { server: SERVER, agent: ORGANIZER, record: 'demo-pilot-record' };

// ─── What is stored ─────────────────────────────────────────────────────────

interface StoredProposal {
  id: number;
  author: string;
  title: string;
  body: string;
  at: number;
  replaces: number | null;
  cosigners: string[];
}

interface StoredComment {
  id: number;
  author: string;
  text: string;
  at: number;
  parentId: number;
  about: number | null;
}

/** A ballot the viewer sent (or that a jump past voting made for them). */
export interface ViewerBallot<T> {
  choice: T;
  at: number;
  code: string;
}

export interface DemoState {
  v: number;
  phase: DemoPhase;
  /** When the phase was set (a date). */
  since: number;
  /** When the kickoff call was (a date): round time 0. */
  start: number;
  title: string;
  brief: string;
  /** The rules, with every date in round time (written as if the kickoff was 1 January 1970). */
  settings: RoundSettings;
  proposals: StoredProposal[];
  comments: StoredComment[];
  /** The frozen ballot list once voting has opened. */
  ballot: number[] | null;
  mine: { approval: ViewerBallot<number[]> | null; quadratic: ViewerBallot<Record<number, number>> | null };
  credit: CreditChoice | null;
  /** When the record was published, in round time; null before that. */
  published: number | null;
}

const KEY = 'gloki.pilot.demo.round';
const VERSION = 2;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
/** A phase set longer ago than this starts again from now, so an old demo still shows live countdowns. */
const STALE_MS = 20 * HOUR;
/** How long a ballot is with the boxes before it is on the ledger, in miniature. */
const LEDGER_MS = 30_000;

const isoAt = (ms: number) => new Date(ms).toISOString();

function shifted(settings: RoundSettings, by: number): RoundSettings {
  const move = (iso: string) => isoAt(Date.parse(iso) + by);
  return {
    ...settings,
    joinBy: move(settings.joinBy),
    voteCloses: move(settings.voteCloses),
    moments: settings.moments.map((m) => ({ ...m, at: move(m.at) })),
  };
}

/** Settings with real dates, to round time. */
export const toRoundTime = (settings: RoundSettings, start: number): RoundSettings => shifted(settings, -start);
/** The round's settings with real dates. */
export const settingsOf = (s: DemoState): RoundSettings => shifted(s.settings, s.start);

const joinByOf = (s: DemoState) => Date.parse(s.settings.joinBy);
const closesOf = (s: DemoState) => Date.parse(s.settings.voteCloses);
/** When voting closes, as a date. */
export const closesAtOf = (s: DemoState): number => s.start + closesOf(s);

/** Where "now" is in round time when a phase is entered. */
function phaseTime(s: DemoState, phase: DemoPhase): number {
  const joinBy = joinByOf(s);
  const closes = closesOf(s);
  switch (phase) {
    case 'writing': return Math.min(3.2 * DAY, joinBy / 2);
    case 'voting':
    case 'voted': return joinBy + (closes - joinBy) * 0.4;
    // The page says that counting takes about a minute.
    case 'counting': return closes + MINUTE;
    case 'result': return closes + 20 * HOUR;
    case 'published': return closes + 28 * HOUR;
  }
}

/** Moves the round so that now is `roundTime`, with the kickoff on a full hour, or on a full minute while counting, which is soon over. */
function anchor(s: DemoState, roundTime: number, now: number): void {
  const step = s.phase === 'counting' ? MINUTE : HOUR;
  s.start = Math.floor((now - roundTime) / step) * step;
  s.since = now;
  // Moving back in time never leaves the publishing in the future.
  if (s.published !== null) s.published = Math.min(s.published, now - s.start);
}

function seed(now: number): DemoState {
  const settings: RoundSettings = {
    ...defaultSettings(isoAt(7 * DAY), isoAt(11 * DAY)),
    decides: SAMPLE_DECIDES,
    credits: SAMPLE_CREDITS,
    minCosigners: SAMPLE_MIN_COSIGNERS,
    moments: [
      { key: 'kickoff', at: isoAt(0), minutes: 60, link: 'https://example.org/' },
      { key: 'clinic', at: isoAt(4 * DAY), minutes: 60, link: 'https://example.org/' },
      { key: 'voteOpens', at: isoAt(7 * DAY), minutes: 30, link: 'https://example.org/' },
      { key: 'reveal', at: isoAt(11 * DAY), minutes: 45, link: 'https://example.org/' },
    ],
  };
  settings.research = { ...settings.research, consentVersion: 'draft-demo' };
  const s: DemoState = {
    v: VERSION, phase: 'writing', since: now, start: now, title: ROUND_TITLE, brief: ROUND_BRIEF, settings,
    proposals: PROPOSALS.map((p) => ({
      id: p.id, author: keyOf(p.author), title: p.title, body: p.body, at: p.day * DAY, replaces: p.replaces,
      cosigners: p.cosigners.map(keyOf),
    })),
    comments: COMMENTS.map((c) => ({
      id: c.id, author: keyOf(c.author), text: c.text, at: c.day * DAY, parentId: c.parentId, about: c.about,
    })),
    ballot: null, mine: { approval: null, quadratic: null }, credit: null, published: null,
  };
  anchor(s, phaseTime(s, 'writing'), now);
  return s;
}

// ─── Reading and writing it ─────────────────────────────────────────────────

// Kept in memory when the browser gives no storage (and in Node's tests).
let memory: string | null = null;

function readRaw(): string | null {
  try { return localStorage.getItem(KEY); } catch { return memory; }
}

function writeRaw(raw: string): void {
  try { localStorage.setItem(KEY, raw); } catch { memory = raw; }
}

function parse(raw: string | null): DemoState | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as DemoState;
    return s && s.v === VERSION ? s : null;
  } catch {
    return null;
  }
}

function save(s: DemoState): void {
  writeRaw(JSON.stringify(s));
}

/** The stored round, seeded on first use, moved on by the clock where that is due. */
export function load(now = voteNow()): DemoState {
  const stored = parse(readRaw());
  const s = stored ?? seed(now);
  let changed = !stored;
  if (now - s.since > STALE_MS || s.since > now + MINUTE) {
    anchor(s, phaseTime(s, s.phase), now);
    changed = true;
  } else if ((s.phase === 'voting' || s.phase === 'voted') && now >= closesAtOf(s)) {
    s.phase = 'counting';
    changed = true;
  }
  if (changed) save(s);
  return s;
}

/** Reads, changes and stores the round in one go; what `change` throws leaves it as it was. */
export function update<T>(change: (s: DemoState, now: number) => T): T {
  const now = voteNow();
  const s = load(now);
  const answer = change(s, now);
  save(s);
  return answer;
}

/**
 * The round for a public page. A browser that never opened the demo (a visitor
 * with the result link) gets the finished sample round, and nothing is stored,
 * so a later demo in this browser still starts in the writing week.
 */
export function loadPublic(now = voteNow()): DemoState {
  if (parse(readRaw())) return load(now);
  const s = seed(now);
  enter(s, 'published', now);
  return s;
}

// ─── Phases ─────────────────────────────────────────────────────────────────

/** Moves a round to a phase and makes what must be true there true. */
function enter(s: DemoState, phase: DemoPhase, now: number): void {
  s.phase = phase;
  if (phase === 'writing') s.ballot = null;
  else s.ballot ??= ballotList(draftsOfState(s), s.settings).map((d) => d.id);
  if (phase === 'writing' || phase === 'voting') s.mine = { approval: null, quadratic: null };
  anchor(s, phaseTime(s, phase), now);
  s.published = phase === 'published' ? closesOf(s) + 25 * HOUR : null;
}

/** The viewer's ballots after a jump past voting: their own, or the model's when the presenter skipped the vote. */
function fillMine(s: DemoState, now: number): void {
  // Sent before the close, and long enough ago to be on the ledger.
  const at = Math.min(now - s.start, closesOf(s)) - 10 * MINUTE;
  const { approval, quadratic } = s.mine;
  if (approval) approval.at = Math.min(approval.at, at);
  if (quadratic) quadratic.at = Math.min(quadratic.at, at);
  if (approval || quadratic) return;
  const ballots = ballotsOf(0, modelDrafts(s), s.settings.decides, s.settings.credits);
  if (ballots.approval) s.mine.approval = { choice: ballots.approval, at, code: newCode() };
  if (ballots.quadratic) {
    const given = Object.entries(ballots.quadratic).filter(([, votes]) => votes > 0);
    s.mine.quadratic = { choice: Object.fromEntries(given), at, code: newCode() };
  }
}

/** A receipt code in the real layer's form. Random, so it says nothing about the choices. */
export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function getDemoPhase(): DemoPhase {
  return load().phase;
}

/**
 * Moves to a phase. Going back to `writing` or `voting` drops the viewer's
 * ballots, and going back from `published` takes the record away; drafts,
 * co-signatures, comments and the credit choice stay. Only `voted` gives a
 * viewer without ballots some: a later phase counts the sample members alone,
 * which is the round of the sample dataset (tools/pilot-research).
 */
export function setDemoPhase(phase: DemoPhase): void {
  update((s, now) => {
    enter(s, phase, now);
    if (phase === 'voted') fillMine(s, now);
  });
}

/**
 * The step switch's jump. Past voting it leaves the viewer as someone who
 * voted, so the receipt, the thank-you page and the research record have
 * something to show: `drawOrder` draws the order the two ballots are shown in,
 * as the ballot screens do (research.ts).
 */
export function jumpToPhase(phase: DemoPhase, drawOrder: () => unknown): void {
  setDemoPhase(phase);
  if (phase === 'writing' || phase === 'voting') return;
  update(fillMine);
  drawOrder();
}

/** Starts the sample round again from its first content, in the writing week. */
export function resetDemoRound(): void {
  save(seed(voteNow()));
}

/** Opens the vote on a given list (the organizer's page), from now until `closesAt`. */
export function openVote(s: DemoState, draftIds: number[], closesAt: number, now: number): void {
  enter(s, 'voting', now);
  s.ballot = draftIds;
  const before = closesOf(s);
  anchor(s, joinByOf(s), now);
  s.settings.voteCloses = isoAt(closesAt - s.start);
  // Opened early, the close comes later in the round, and the result opens as long after it as before.
  const later = closesOf(s) - before;
  s.settings.moments = s.settings.moments.map((m) => (m.key === 'reveal' ? { ...m, at: isoAt(Date.parse(m.at) + later) } : m));
}

// ─── People ─────────────────────────────────────────────────────────────────

let visitor = false;

/**
 * Whether the page is shown to someone who is not signed in (visitor.ts). They
 * are VIEWER, also when this browser still holds the id of a session that
 * could not be resumed.
 */
export function setDemoVisitor(on: boolean): void {
  visitor = on;
}

/** The signed-in person's id, read only; the placeholder when nobody is signed in. */
function me(): string {
  if (visitor) return VIEWER;
  try {
    const user = JSON.parse(localStorage.getItem('user') ?? 'null') as { publicKey?: unknown } | null;
    if (typeof user?.publicKey === 'string' && user.publicKey) return user.publicKey;
  } catch { /* nobody is signed in, or there is no storage */ }
  return VIEWER;
}

/** A stored person as the screens see them. */
export function signerOf(key: string): Signer {
  const p = personOf(key);
  return { agent: key === VIEWER ? me() : key, name: p ? nameOf(p) : '', country: p?.country ?? '' };
}

// ─── Derived ────────────────────────────────────────────────────────────────

/** Every proposal as a draft, people still under their stored ids. */
export function draftsOfState(s: DemoState): Draft[] {
  return linkRevisions(s.proposals.map((p) => {
    const author = personOf(p.author);
    return {
      id: p.id, title: p.title, body: p.body, author: p.author, authorName: author ? nameOf(author) : '',
      country: author?.country ?? '', at: s.start + p.at, replaces: p.replaces,
      cosigners: p.cosigners.map((key) => ({ ...signerOf(key), agent: key })),
    };
  }));
}

/** The same drafts for the screens: the viewer under their signed-in id. */
export function draftsForScreens(s: DemoState, now: number): Draft[] {
  return draftsOfState(s).map((d) => ({
    ...d,
    author: signerOf(d.author).agent,
    at: Math.min(d.at, now),
    cosigners: d.cosigners.map((c) => signerOf(c.agent)),
  }));
}

/** The drafts on the ballot, in ballot order; empty before voting. */
export function ballotDrafts(s: DemoState): Draft[] {
  const byId = new Map(draftsOfState(s).map((d) => [d.id, d]));
  return (s.ballot ?? []).map((id) => byId.get(id)).filter((d): d is Draft => !!d);
}

const modelDrafts = (s: DemoState) => ballotDrafts(s).map((d) => ({ id: d.id, rootId: d.rootId }));

export const ballotLabels = (s: DemoState): string[] => ballotDrafts(s).map(labelFor);

export const isOpen = (s: DemoState): boolean => s.phase === 'voting' || s.phase === 'voted';

/** The ballots are opened and counted, published or not. */
export const isCounted = (s: DemoState): boolean => s.phase === 'result' || s.phase === 'published';

/** Whether a ballot of the viewer's has reached the ledger: a little after it was sent, and always once voting closed. */
export const landed = (s: DemoState, ballot: ViewerBallot<unknown>): boolean =>
  !isOpen(s) || voteNow() >= s.start + ballot.at + LEDGER_MS;

const onLedger = <T>(s: DemoState, ballot: ViewerBallot<T> | null): T | null => (ballot && landed(s, ballot) ? ballot.choice : null);

/** Every ballot on the sample ledger: the model's, and the viewer's own. */
function ballotsIn(s: DemoState): PersonBallots[] {
  const drafts = modelDrafts(s);
  const arrived = isOpen(s) ? ARRIVALS.slice(0, EARLY_BALLOTS) : ARRIVALS;
  return [
    ...arrived.map((person) => ballotsOf(person, drafts, s.settings.decides, s.settings.credits)),
    { approval: onLedger(s, s.mine.approval), quadratic: onLedger(s, s.mine.quadratic) },
  ];
}

/** One method's count over what is in now. */
export function countOf(s: DemoState, kind: BallotKind): MethodResult {
  return s.ballot ? count(kind, ballotDrafts(s).map((d) => d.id), ballotsIn(s)) : methodResult(kind, [], [], { cast: 0, counted: 0, spoiled: 0 });
}

/** The round's result under its rules; null until it is counted. */
export function resultOfState(s: DemoState): RoundResult | null {
  if (!isCounted(s)) return null;
  const { decides } = s.settings;
  return resultOf(countOf(s, decides), countOf(s, decides === 'approval' ? 'quadratic' : 'approval'), PEOPLE.length);
}

export const BALLOT_LINK: BallotLink = {
  v: 1, contract: 'demo-pilot-ballot', server: SERVER, agent: ORGANIZER, deciding: 1, comparison: 2,
};

export const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/** What a write takes in the demo: long enough to see a button work, short enough to present. */
export const WRITE_MS = 350;

/** Refuses any address but the sample round's. */
export function assertRound(ref: RoundRef): void {
  if (ref.round !== DEMO_ROUND.round || !sameAgent(ref.community, DEMO_ROUND.community)) {
    throw new Error(`pilot/not-a-round: the demo has no round ${ref.round}`);
  }
}
