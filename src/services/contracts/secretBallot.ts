// An issue's secret vote: SecretBallot.sol, deployed by the issue's organizer
// on their own node and made public. The issue points to it with one property
// (`secret_ballot`), so nothing about the issue contract changes.
//
// What happens where:
//   - A member has one ballot paper per community: the public key of an
//     identity this device keeps, registered in the community when they join
//     (glokiEngageCommunity.ts). It serves every secret vote of the community.
//   - Whoever sets a vote up copies the papers of the members who may vote
//     onto the ballot's roll, and the roll closes. Each device checks the
//     roll against the community's own list of papers.
//   - The roll and the poll are read from the organizer's public copy. Every
//     reader asks the same questions: no request names the member who asks,
//     or anything of theirs (README, "What the organizer's node sees").
//   - A ballot is made on the device and handed to the ballot boxes over plain
//     HTTPS. It never goes through the member's own node or agent: the ledger
//     must not show who cast it.
//   - After the close the boxes count. Anyone else may too (countPoll).
//
// The ballot library (services/ballot) is loaded only when an issue has a
// secret vote, or its organizer sets one up: it carries the proof system.
// Not audited (services/ballot/README.md).
import { currentAgent, deploy, publicRead, write, type ContractHost } from '../ibc';
import { SECRET_BALLOT } from '../contractSources';
import { getBallotPapers, registerBallotPaper, type BallotPaper } from './glokiEngageCommunity';
import type { BallotReceipt, BeaconChain, BoxAnswer, PassedBallot, Poll, PollRecord, SealRules } from '../ballot/index.ts';

const lib = () => import('../ballot/index.ts');
// A member's ballot paper is looked at on every visit to their community: that takes the identity alone, not the proof system.
const ids = () => import('../ballot/identity.ts');

// ─── The ballot boxes this build of the app trusts ──────────────────────────

/** The boxes' drand chain and the boxes' addresses: VITE_BALLOT_NETWORK, as JSON. */
export interface BallotNetwork {
  chain: BeaconChain;
  /** Where a round's signature can be fetched (drand's HTTP form). The boxes, unless the setting names others. */
  sources: string[];
  /** The boxes that hand ballots in. */
  boxes: string[];
  /** Each box's public hand-in key, by its address: a ballot is sealed to one box and sent through another. */
  keys: Record<string, string>;
}

const NETWORK_SETTING: string = import.meta.env.VITE_BALLOT_NETWORK ?? '';

/** Whether this build knows any ballot boxes. Without them the app offers no secret vote. */
export const secretVoteAvailable = (): boolean => NETWORK_SETTING.trim() !== '';

let network: Promise<BallotNetwork> | null = null;

const isUrl = (u: unknown): u is string => typeof u === 'string' && /^https?:\/\/[^\s]+$/.test(u);
const urlList = (v: unknown): string[] | null => (Array.isArray(v) && v.length > 0 && v.every(isUrl) ? (v as string[]) : null);
/** Boxes are named by address, or as {url, key} with the box's public hand-in key. */
function boxList(v: unknown): { url: string; key?: string }[] | null {
  if (!Array.isArray(v) || v.length === 0) return null;
  const out = v.map((b: unknown) => (isUrl(b) ? { url: b } : b && typeof b === 'object' && isUrl((b as { url?: unknown }).url) ? (b as { url: string; key?: string }) : null));
  return out.every((b) => b !== null) ? out : null;
}

/** The setting, checked: the chain's hash is worked out here, never taken from the setting. */
function ballotNetwork(): Promise<BallotNetwork> {
  network ??= (async () => {
    if (!secretVoteAvailable()) throw new Error('This app was built without ballot boxes');
    const { beaconChainOf, isHandinKey, trimBoxUrl } = await lib();
    const raw = JSON.parse(NETWORK_SETTING) as { chain?: Record<string, unknown>; sources?: unknown; boxes?: unknown };
    const named = boxList(raw.boxes);
    if (!raw.chain || !named) throw new Error('VITE_BALLOT_NETWORK needs a chain and at least one box');
    const boxes = named.map((b) => trimBoxUrl(b.url));
    const keys: Record<string, string> = {};
    for (const b of named) {
      if (b.key === undefined) continue;
      // A key that is there and wrong is a mistake in the build, not a box without one.
      if (!isHandinKey(b.key)) throw new Error(`VITE_BALLOT_NETWORK: the hand-in key of ${b.url} is not a key`);
      keys[trimBoxUrl(b.url)] = b.key;
    }
    const c = raw.chain;
    const chain = beaconChainOf({
      public_key: String(c.public_key ?? ''),
      period: Number(c.period),
      genesis_time: Number(c.genesis_time),
      group_hash: String(c.group_hash ?? c.groupHash ?? ''),
      beacon_id: String(c.beacon_id ?? ''),
    });
    return { chain, boxes, keys, sources: urlList(raw.sources) ?? boxes };
  })();
  return network;
}

/** The ballot boxes' own pages, where a ballot code can be pasted in by hand. */
export const ballotBoxPages = async (): Promise<string[]> => (await ballotNetwork()).boxes;

const sealRules = async (): Promise<SealRules> => ({ trustedBeacons: [(await ballotNetwork()).chain.hash] });

/** The circuit and proving key, served by the app itself (public/ballot). */
const artifacts = () => ({
  wasm: `${import.meta.env.BASE_URL}ballot/semaphore-16.wasm`,
  zkey: `${import.meta.env.BASE_URL}ballot/semaphore-16.zkey`,
});

// ─── The link from an issue to its ballot ───────────────────────────────────

/** The issue property that holds the link. */
export const SECRET_BALLOT_PROPERTY = 'secret_ballot';

/** Where an issue's ballot lives: the contract, the organizer's node and agent, and the one poll that is the issue's vote. */
export interface BallotLink {
  contract: string;
  server: string;
  agent: string;
  poll: number;
}

/**
 * Whether an issue says it votes in secret. Any value at all counts: an issue
 * with a link this app cannot use must not fall back to an open vote.
 */
const hasBallotLink = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';

function parseBallotLink(value: unknown): BallotLink | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const v = JSON.parse(value) as Partial<BallotLink>;
    const ok =
      typeof v.contract === 'string' && /^0x[0-9a-f]{64}$/.test(v.contract) &&
      typeof v.server === 'string' && /^https?:\/\/[^\s]+$/.test(v.server) &&
      typeof v.agent === 'string' && /^0x[0-9a-fA-F]{40}$/.test(v.agent) &&
      typeof v.poll === 'number' && Number.isSafeInteger(v.poll) && v.poll >= 1;
    return ok ? { contract: v.contract!, server: v.server!, agent: v.agent!, poll: v.poll! } : null;
  } catch {
    return null;
  }
}

// An issue's authors can rewrite the property that holds the link. What this
// device once saw as an issue's secret ballot therefore stays its ballot here:
// an issue whose link later disappears, or points elsewhere, is not offered as
// an open vote (or as another secret one) to someone who may have voted already.
const SEEN_NAME = 'gloki.ballot.issues';
const sameBallot = (a: BallotLink, b: BallotLink): boolean => a.contract === b.contract && a.poll === b.poll;

function seenLinks(): Record<string, BallotLink> {
  try {
    return (JSON.parse(localStorage.getItem(SEEN_NAME) ?? '{}') ?? {}) as Record<string, BallotLink>;
  } catch {
    return {};
  }
}

/** Notes, on this device, the ballot an issue votes by. */
export function rememberIssueBallot(initiativeId: string, link: BallotLink): void {
  const seen = seenLinks();
  if (seen[initiativeId]) return;
  localStorage.setItem(SEEN_NAME, JSON.stringify({ ...seen, [initiativeId]: link }));
}

/**
 * How an issue votes, from the value of its link property: `open`, its ballot's
 * link, or `unusable`: the issue says it votes in secret (or said so to this
 * device before) and what it now points to cannot be used here. `usable` is
 * whether this build knows ballot boxes at all.
 */
export function issueBallotLink(initiativeId: string, value: unknown, usable: boolean): BallotLink | 'open' | 'unusable' {
  const before = seenLinks()[initiativeId];
  if (!hasBallotLink(value)) return before ? 'unusable' : 'open';
  const link = usable ? parseBallotLink(value) : null;
  if (!link || (before && !sameBallot(before, link))) return 'unusable';
  return link;
}

const hostOf = (link: BallotLink): ContractHost => ({ server: link.server, agent: link.agent });
const sameAgent = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

// ─── Reading a ballot ───────────────────────────────────────────────────────

/** The fewest voters this app makes a ballot among, whatever the poll itself asks for. */
export const MIN_VOTERS = 3;

export interface SecretPoll {
  id: number;
  kind: 'approval' | 'quadratic';
  question: string;
  /** What each choice stands for: for an issue's vote, the solutions' ids. */
  labels: string[];
  credits: number;
  minRoll: number;
  /** Seconds. */
  closesAt: number;
  /** Seconds: when the ballots become readable. */
  opensAt: number;
  /** Seconds: no ballot is opened after this. */
  openingEndsAt: number;
  cast: number;
  counted: number;
  spoiled: number;
  totals: number[];
  /** Whether this device would seal a ballot to this poll: its beacon is the app's, and its times leave no gap. */
  safe: boolean;
  /** The poll as the ballot library takes it. */
  poll: Poll;
}

export interface SecretBallotState {
  link: BallotLink;
  subject: string;
  /** The roll: one identity commitment per voter. It names nobody, and has not changed since the poll was opened. */
  commitments: bigint[];
  /** The link's poll; null when this app cannot read it. */
  poll: SecretPoll | null;
  /** The commitment of every ballot on the ledger for that poll. */
  ballots: string[];
  /** When the reading was asked for, in seconds by this device's clock. */
  readAt: number;
}

const SHARE_MS = 3000;

/** `get_vote`'s reply. */
interface VoteRecord {
  subject: string;
  commitments: string[];
  poll: PollRecord;
  ballots: string[];
}
const recent = new Map<string, { at: number; value: Promise<SecretBallotState> }>();
const shareKey = (link: BallotLink) => `${link.contract}/${link.poll}`;

/** Forgets what was read of a ballot, after this device changed it in its owner's name. */
function forget(link: BallotLink): void {
  recent.delete(shareKey(link));
}

/**
 * The roll and the poll, from the organizer's public copy. Several screens ask
 * at once; they share one reading. Every device sends these same requests, so
 * the node that answers learns nothing about the member behind one.
 */
export function readSecretBallot(link: BallotLink, fresh = false): Promise<SecretBallotState> {
  const cached = recent.get(shareKey(link));
  if (!fresh && cached && Date.now() - cached.at < SHARE_MS) return cached.value;
  const value = (async (): Promise<SecretBallotState> => {
    const { pollOf, opensAt, assertSafeToSeal } = await lib();
    const readAt = Date.now() / 1000;
    // One read holds it all: the node limits public reads per network address, and members may share one.
    const vote = (await (publicRead(hostOf(link), link.contract, 'get_vote', { poll_id: link.poll }) as Promise<VoteRecord>).catch((err: unknown) => {
      // A link to a poll the ballot does not hold is a link this app cannot use, not a failed reading.
      if (/Unknown poll/.test(String(err instanceof Error ? err.message : err))) return null;
      throw err;
    }));
    if (!vote || !Array.isArray(vote.commitments)) return { link, subject: '', commitments: [], poll: null, ballots: [], readAt };
    const record = vote.poll;
    let poll: SecretPoll | null;
    try {
      const parsed = pollOf(link.poll, record);
      let safe = true;
      try {
        assertSafeToSeal(parsed.timelock, parsed.closes_at, parsed.opening_ends_at, await sealRules());
      } catch {
        safe = false;
      }
      poll = {
        id: link.poll,
        kind: parsed.kind,
        question: record.question,
        labels: parsed.labels,
        credits: parsed.credits,
        minRoll: parsed.min_roll,
        closesAt: parsed.closes_at,
        opensAt: opensAt(parsed),
        openingEndsAt: parsed.opening_ends_at,
        cast: Number(record.cast),
        counted: Number(record.counted),
        spoiled: Number(record.spoiled),
        totals: record.totals.map(Number),
        safe,
        poll: parsed,
      };
    } catch {
      poll = null; // a poll this app cannot read is not offered
    }
    return { link, subject: vote.subject, commitments: vote.commitments.map(BigInt), poll, ballots: vote.ballots, readAt };
  })();
  recent.set(shareKey(link), { at: Date.now(), value });
  value.catch(() => recent.delete(shareKey(link)));
  return value;
}

/** An issue's vote, from its ballot: the link's poll, when the ballot says it is about this issue and the poll is one the Vote stage can show. */
export const issuePoll = (state: SecretBallotState, initiativeId: string): SecretPoll | null =>
  state.subject === initiativeId && state.poll?.kind === 'quadratic' ? state.poll : null;

/**
 * Whether a poll's totals are its result: its round is out, and every ballot
 * is counted or the time for opening ballots is over. Until then the ledger
 * holds a count in progress, which the app does not show as the outcome.
 */
export const resultsAreOut = (poll: SecretPoll, now = Date.now() / 1000): boolean =>
  now >= poll.opensAt && (poll.counted + poll.spoiled >= poll.cast || (now >= poll.openingEndsAt && poll.counted + poll.spoiled > 0));

/** The name of the error a stage change gets while the issue's secret vote is still open or being counted. */
export const SECRET_VOTE_NOT_COUNTED = 'SecretVoteNotCounted';

/** Whether a poll ended without a result: ballots were cast, and none was opened in the time for it. */
export const wentUncounted = (poll: SecretPoll, now = Date.now() / 1000): boolean =>
  now >= poll.openingEndsAt && poll.cast > 0 && poll.counted + poll.spoiled === 0;

// ─── This device's ballot paper ─────────────────────────────────────────────
// One secret per person and browser, kept in localStorage. The identity for
// each community is derived from it, so one secret covers every community
// and every vote. It never leaves the device unless its owner copies it out
// (exportBallotKey). Keys brought from the owner's other devices are kept
// beside it, never over it.

const keyName = (agent: string) => `gloki.ballot.key.${agent.toLowerCase()}`;
const broughtName = (agent: string) => `gloki.ballot.keys.${agent.toLowerCase()}`;
const receiptsName = (agent: string) => `gloki.ballot.receipts.${agent.toLowerCase()}`;
const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (h) => parseInt(h, 16));
const isSecret = (text: unknown): text is string => typeof text === 'string' && /^[0-9a-f]{64}$/.test(text);

function ownSecret(agent: string): string | null {
  const text = localStorage.getItem(keyName(agent));
  return isSecret(text) ? text : null;
}

function broughtSecrets(agent: string): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(broughtName(agent)) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter(isSecret) : [];
  } catch {
    return [];
  }
}

async function deviceSecret(agent: string): Promise<Uint8Array> {
  const stored = ownSecret(agent);
  if (stored) return unhex(stored);
  const { newVoterSecret } = await ids();
  const secret = newVoterSecret();
  localStorage.setItem(keyName(agent), hex(secret));
  return secret;
}

/** A community's ballot papers, each with the commitment a roll holds for it. */
export interface CommunityPapers {
  communityId: string;
  papers: (BallotPaper & { commitment: bigint })[];
}

/** The community's ballot papers, from the member's own copy of the community. Fails with NO_BALLOT_PAPERS for a community from before them. */
export async function readPapers(communityId: string, fresh = false): Promise<CommunityPapers> {
  const [papers, { commitmentOfKey }] = await Promise.all([getBallotPapers(communityId, fresh), ids()]);
  return { communityId, papers: papers.map((p) => ({ ...p, commitment: commitmentOfKey(p.x, p.y) })) };
}

/** Every secret this device holds for a member, each with the commitment of its identity in the community. */
async function heldIn(communityId: string, agent: string): Promise<{ secret: Uint8Array; commitment: bigint }[]> {
  const own = ownSecret(agent);
  const held = [...(own ? [own] : []), ...broughtSecrets(agent)];
  if (held.length === 0) return [];
  const { voterIdentityFor, commitmentOf } = await ids();
  return held.map((text) => {
    const secret = unhex(text);
    return { secret, commitment: commitmentOf(voterIdentityFor(secret, communityId)) };
  });
}

/**
 * Where a member's ballot paper for a community is:
 * - `here`: their paper (the last one they registered) is one this device holds;
 * - `elsewhere`: they have one, and this device does not hold it;
 * - `none`: they have not registered one yet.
 */
export type PaperPlace = 'here' | 'elsewhere' | 'none';

export async function paperPlace(papers: CommunityPapers, agent: string): Promise<PaperPlace> {
  const mine = papers.papers.filter((p) => sameAgent(p.agent, agent));
  if (mine.length === 0) return 'none';
  const last = mine[mine.length - 1].commitment;
  return (await heldIn(papers.communityId, agent)).some((h) => h.commitment === last) ? 'here' : 'elsewhere';
}

/**
 * Registers this device's ballot paper for a community: the member's first
 * (silently, as part of joining), or with `replace` a new one in place of a
 * paper another device holds (their node asks for their passkey). A new paper
 * counts for votes set up from then on.
 */
export async function takeBallotPaper(communityId: string, replace = false): Promise<void> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { voterIdentityFor } = await ids();
  const [x, y] = voterIdentityFor(await deviceSecret(agent), communityId).publicKey;
  await registerBallotPaper(communityId, { key_x: x.toString(), key_y: y.toString() }, replace);
}

// A member's first paper is taken once per community and visit, whatever number of screens ask.
const taking = new Map<string, Promise<PaperPlace>>();

/**
 * Makes sure the signed-in member has a ballot paper in a community they are
 * a member of: takes one for this device when they have none. Resolves with
 * where their paper is afterwards. A paper another device holds is left alone.
 */
export function ensureBallotPaper(communityId: string): Promise<PaperPlace> {
  const agent = currentAgent();
  if (!agent) return Promise.reject(new Error('Not signed in to a node'));
  const key = `${communityId}/${agent}`.toLowerCase();
  let going = taking.get(key);
  if (!going) {
    going = (async () => {
      const place = await paperPlace(await readPapers(communityId, true), agent);
      if (place !== 'none') return place;
      await takeBallotPaper(communityId);
      return paperPlace(await readPapers(communityId, true), agent);
    })();
    taking.set(key, going);
    going.catch(() => taking.delete(key));
  }
  return going;
}

/** The secret, of those this device holds, behind a ballot paper of the member's that is on this vote's roll. */
async function secretOnRoll(state: SecretBallotState, communityId: string, agent: string): Promise<Uint8Array | null> {
  const held = await heldIn(communityId, agent);
  return held.find((h) => state.commitments.includes(h.commitment))?.secret ?? null;
}

const KEY_PREFIX = 'gloki-ballot-key-1.';

/** The key behind this member's ballot paper in a community, as text to carry to another device. Whoever holds it can vote as its owner. */
export async function exportBallotKey(papers: CommunityPapers, agent: string): Promise<string | null> {
  const mine = papers.papers.filter((p) => sameAgent(p.agent, agent)).map((p) => p.commitment);
  const held = await heldIn(papers.communityId, agent);
  // The latest of the member's papers this device holds.
  for (let i = mine.length - 1; i >= 0; i--) {
    const found = held.find((h) => h.commitment === mine[i]);
    if (found) return KEY_PREFIX + hex(found.secret);
  }
  return null;
}

/**
 * Takes a ballot key from another device, beside the ones already here: only
 * when it is the key behind one of this member's ballot papers in the
 * community. Says `not-a-key` for text that is not a ballot key, `wrong` for
 * one that is not theirs here.
 */
export async function importBallotKey(papers: CommunityPapers, agent: string, text: string): Promise<'ok' | 'not-a-key' | 'wrong'> {
  const body = text.replace(/\s+/g, '');
  const secret = body.slice(KEY_PREFIX.length);
  if (!body.startsWith(KEY_PREFIX) || !isSecret(secret)) return 'not-a-key';
  const { voterIdentityFor, commitmentOf } = await ids();
  const commitment = commitmentOf(voterIdentityFor(unhex(secret), papers.communityId));
  if (!papers.papers.some((p) => sameAgent(p.agent, agent) && p.commitment === commitment)) return 'wrong';
  const brought = broughtSecrets(agent);
  if (secret !== ownSecret(agent) && !brought.includes(secret)) localStorage.setItem(broughtName(agent), JSON.stringify([...brought, secret]));
  return 'ok';
}

/**
 * Where a member stands in a vote:
 * - `here`: a ballot paper of theirs is on the roll, and this device holds it;
 * - `elsewhere`: one is on the roll, and this device does not hold it;
 * - `left-out`: none is. The roll was written when the vote was set up, from
 *   the papers the members who could vote had then.
 */
export type Enrolment = 'here' | 'elsewhere' | 'left-out';

export async function enrolmentOf(state: SecretBallotState, papers: CommunityPapers, agent: string): Promise<Enrolment> {
  if (await secretOnRoll(state, papers.communityId, agent)) return 'here';
  const mine = papers.papers.filter((p) => sameAgent(p.agent, agent));
  return mine.some((p) => state.commitments.includes(p.commitment)) ? 'elsewhere' : 'left-out';
}

/**
 * The roll held against the community's own list of ballot papers: how many
 * of its voters are among `members` (the members this device counts as able
 * to vote), one paper each, and how many are not: papers of other people, of
 * nobody the community lists, or a second paper of one member. The ballot's
 * contract takes its organizer's word for the roll; this is the check on it.
 */
export function crowdOf(state: SecretBallotState, papers: CommunityPapers, members: readonly string[]): { peers: number; strangers: number } {
  const owner = new Map(papers.papers.map((p) => [p.commitment, p.agent.toLowerCase()]));
  const eligible = new Set(members.map((m) => m.toLowerCase()));
  const counted = new Set<string>();
  for (const c of state.commitments) {
    const who = owner.get(c);
    if (who !== undefined && eligible.has(who)) counted.add(who);
  }
  return { peers: counted.size, strangers: state.commitments.length - counted.size };
}

// ─── Receipts ───────────────────────────────────────────────────────────────
// What the device keeps of a ballot it made: enough to find it on the ledger,
// to show its owner what they chose, and to hand it in again by another route.

interface StoredReceipt {
  /** The ballot's commitment, as the ledger lists it. */
  commitment: string;
  choices: string[];
  salt: string;
  /** The ballot code, for handing in by hand (the boxes' paste-in pages). */
  code: string;
  /** When a box said it took the ballot, in seconds; 0 before that. */
  sentAt: number;
  /** The latest the boxes said it will be on the ledger, in seconds: they hand ballots in together. */
  by?: number;
  /** The same ballot sealed to one box, as text: for handing in by hand at another box's page. */
  pass?: string;
  /** The box whose page `pass` is for: the one that passes it on and cannot read it. */
  passAt?: string;
  /** The ballot as sealed for each box it goes through, by that box's address: a second try sends these same texts. */
  sealed?: Record<string, PassedBallot>;
  /** A box said this ballot paper had already been used: by a ballot from another device. */
  used?: boolean;
}

function receipts(agent: string): Record<string, StoredReceipt> {
  try {
    return (JSON.parse(localStorage.getItem(receiptsName(agent)) ?? '{}') ?? {}) as Record<string, StoredReceipt>;
  } catch {
    return {};
  }
}

const receiptKey = (link: BallotLink) => `${link.contract}/${link.poll}`;

function saveReceipt(agent: string, link: BallotLink, receipt: StoredReceipt): void {
  localStorage.setItem(receiptsName(agent), JSON.stringify({ ...receipts(agent), [receiptKey(link)]: receipt }));
}

export interface MyBallot {
  choices: number[];
  /** The ballot as text, to paste into a box's page: sealed to one box where the boxes have hand-in keys. */
  code: string;
  /** The box whose page that text is for, where it is sealed: that box passes it on and cannot read it. */
  page: string | null;
  /** When a box said it took the ballot, in seconds; 0 before that. */
  sentAt: number;
  /** The latest the boxes said it will be on the ledger, in seconds; 0 when they named no time. */
  by: number;
  /** Whether the ballot is on the ledger, unchanged. */
  recorded: boolean;
  /** A box refused it because this ballot paper had already been used from another device. */
  used: boolean;
}

/**
 * The ballot this device made for the link's poll, or null. Whether it is on
 * the ledger is read off the list every device fetches: the node is never
 * asked about this ballot in particular.
 */
export function myBallot(state: SecretBallotState, agent: string): MyBallot | null {
  const r = receipts(agent)[receiptKey(state.link)];
  if (!r) return null;
  return { choices: r.choices.map(Number), code: r.pass ?? r.code, page: (r.pass && r.passAt) || null, sentAt: r.sentAt ?? 0, by: r.by ?? 0, recorded: state.ballots.includes(r.commitment), used: r.used === true };
}

/** What this device chose in the link's poll, if it made a ballot there (one number of votes per label). */
export function myChoices(link: BallotLink, agent: string): number[] | null {
  return receipts(agent)[receiptKey(link)]?.choices.map(Number) ?? null;
}

// ─── Voting ─────────────────────────────────────────────────────────────────

const SERVE_TIMEOUT_MS = 30_000;
/** A box joins the ballot before it answers, which takes a node a while the first time. */
const FIRST_SERVE_TIMEOUT_MS = 180_000;

/** Asks each box to serve a ballot. A box that already does, or whose steward allowed the organizer, answers ok. */
async function askBoxesToServe(link: BallotLink, boxes: readonly string[], timeoutMs: number): Promise<boolean[]> {
  return Promise.all(
    boxes.map(async (url) => {
      try {
        const res = await fetch(new URL('serve', url.endsWith('/') ? url : `${url}/`), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ contract: link.contract, server: link.server, agent: link.agent }),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(timeoutMs),
        });
        return res.ok;
      } catch {
        return false;
      }
    }),
  );
}

export type VoteStep = 'preparing' | 'sending';

/**
 * How handing a ballot in went: `sent` (a box said it took it), `kept`
 * (made and kept, not sent, as asked), `failed` (no box took it; it is kept)
 * or `used` (the ballot paper had already been used from another device).
 */
export type CastOutcome = 'sent' | 'kept' | 'failed' | 'used';

/**
 * Makes this member's ballot for the issue's poll and hands it to the ballot
 * boxes. `choices` holds one number per label. When no box takes it, the
 * ballot is kept and can be handed in by hand (myBallot gives its code).
 * Making the ballot takes a few seconds on a phone. With `send` false the
 * ballot is only made and kept: for a member who hands it in themselves, for
 * instance through Tor, so that no box sees their address.
 *
 * The ballot is made from `state`, the roll as the page last read it: nothing
 * is read from the organizer's node here, before or after, so that node sees
 * no request of this member's next to the ballot's arrival. `communityId` is
 * the community the issue belongs to, as the page knows it: the member's
 * identity is the one for that community.
 *
 * Where the boxes have hand-in keys, the ballot goes sealed to one box and
 * through another, once for each box as the one it goes through: the box that
 * sees this device's address cannot read the ballot, and the box that reads
 * it sees only the other box. The boxes hand ballots in together, so `sent`
 * means a box holds it, not that it is on the ledger yet (myBallot's `by`).
 *
 * A sealed ballot needs both boxes of its way to reach the ledger. So when a
 * box does not take its part, and when a ballot sent before is sent again
 * (the page offers that once the promised time has passed without it), the
 * ballot also goes to every box unsealed, as it would without hand-in keys:
 * the vote counts for more than hiding this device's address from one box.
 */
export async function castSecretVote(
  state: SecretBallotState,
  communityId: string,
  choices: readonly number[],
  onStep?: (step: VoteStep) => void,
  send = true,
): Promise<CastOutcome> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { link, poll } = state;
  if (!poll) throw new Error('This ballot has no poll this app can read');
  const kept = receipts(agent)[receiptKey(link)];
  const { makeBallot, encodeBallotCode, encodePassCode, passBallot, rollOf, sealForBox, voterIdentityFor, submitBallotCode, toHex } = await lib();
  const { boxes, keys } = await ballotNetwork();
  const openers = boxes.filter((url) => keys[url]);
  /** The ballot sealed to the box after `carrier` among those with a key. */
  const sealedPast = (carrier: string, text: string) => {
    const to = openers[(openers.indexOf(carrier) + 1) % openers.length];
    return sealForBox(link.contract, link.poll, to, keys[to], text);
  };
  let code = kept?.code;
  if (!kept) {
    onStep?.('preparing');
    const secret = await secretOnRoll(state, communityId, agent);
    if (!secret) throw new Error('This device holds no ballot paper for this vote');
    const { ballot, receipt } = await makeBallot({
      identity: voterIdentityFor(secret, communityId),
      roll: rollOf(state.commitments),
      poll: poll.poll,
      choices: choices.map(BigInt),
      artifacts: artifacts(),
      rules: await sealRules(),
    });
    code = encodeBallotCode(link.contract, ballot);
    // Sealed once for each box it goes through, and kept: a second try sends the same texts, so a box that
    // has one already does not count it as another ballot.
    const sealed = openers.length >= 2 ? Object.fromEntries(openers.map((carrier) => [carrier, sealedPast(carrier, code!)])) : undefined;
    // For handing in by hand: one of them, for the page of the box that passes it on and cannot read it.
    const passAt = sealed ? openers[Math.floor(Math.random() * openers.length)] : undefined;
    // Kept before it is sent: one person has one ballot per poll, so a second try must send this same one.
    saveReceipt(agent, link, {
      ...storedReceipt(receipt, toHex(ballot.commitment), code),
      ...(sealed && passAt ? { sealed, passAt, pass: encodePassCode(sealed[passAt]) } : {}),
    });
  }
  if (!send) return 'kept';
  onStep?.('sending');
  await askBoxesToServe(link, boxes, SERVE_TIMEOUT_MS);
  // Two boxes with keys or more: through each, sealed to the next. Otherwise straight to every box, as a box without a key expects.
  const sealedWay = openers.length >= 2 && !(kept && (kept.sentAt ?? 0) > 0);
  const envelopes = receipts(agent)[receiptKey(link)]?.sealed ?? {};
  const answers = sealedWay
    ? await Promise.all(openers.map((carrier) => passBallot(carrier, envelopes[carrier] ?? sealedPast(carrier, code!))))
    : await submitBallotCode(boxes, code!);
  // A box that is away, or refuses its part, leaves the others holding what they cannot finish alone:
  // then the ballot goes to every box unsealed as well. Not when a box is only busy (429): anyone can
  // make a box busy, and must not be able to make devices give up the sealed way by that.
  const away = (a: BoxAnswer) => !a.ok && a.status !== 429 && !/already voted|closed/i.test(a.message);
  if (sealedWay && answers.some(away)) {
    answers.push(...(await submitBallotCode(boxes, code!)));
  }
  const now = receipts(agent)[receiptKey(link)];
  if (answers.some((a) => a.ok)) {
    const sentAt = Math.floor(Date.now() / 1000);
    // The boxes hand ballots in together: each says by when. To the full minute above, as the page
    // shows minutes, and never later than the close.
    const latest = Math.max(0, ...answers.filter((a) => a.ok).map((a) => a.by ?? 0));
    const by = Math.min(poll.closesAt, Math.ceil(latest / 60) * 60);
    saveReceipt(agent, link, { ...now, sentAt, by, used: false });
    return 'sent';
  }
  if (answers.some((a) => /already voted/i.test(a.message))) {
    saveReceipt(agent, link, { ...now, used: true });
    return 'used';
  }
  return 'failed';
}

const storedReceipt = (receipt: BallotReceipt, commitment: string, code: string): StoredReceipt => ({
  commitment,
  choices: receipt.choices.map(String),
  salt: hex(receipt.salt),
  code,
  sentAt: 0,
});

// ─── Counting ───────────────────────────────────────────────────────────────

const PAGE_SIZE = 200;
const BATCH_SIZE = 50;

/**
 * Opens a closed poll's ballots, as any member may: the boxes do this on their
 * own, so this is for when they have not. Resolves with how many were opened.
 */
export async function countPoll(link: BallotLink, poll: SecretPoll): Promise<number> {
  const { fetchRoundSignature, castBallotsOf, openBallots, openValues } = await lib();
  const { sources } = await ballotNetwork();
  const signature = await fetchRoundSignature({ ...poll.poll.timelock, sources });
  const host = hostOf(link);
  const sealed = [];
  for (let first = 1; ; first += PAGE_SIZE) {
    const page = (await publicRead(host, link.contract, 'get_ballots', { poll_id: poll.id, first, limit: PAGE_SIZE })) as Parameters<typeof castBallotsOf>[0];
    sealed.push(...castBallotsOf(page, first));
    if (page.length < PAGE_SIZE) break;
  }
  const { openings } = await openBallots(poll.poll, sealed, signature);
  for (let i = 0; i < openings.length; i += BATCH_SIZE) {
    await write(link.contract, 'open_ballots', openValues(poll.id, openings.slice(i, i + BATCH_SIZE)), { guest: { host, ...SECRET_BALLOT } });
  }
  forget(link);
  return openings.length;
}

// ─── Organizing ─────────────────────────────────────────────────────────────

/** How long after a poll's round its ballots can still be opened. Until every ballot is counted, the result waits for this. */
const OPENING_SECONDS = 24 * 3600;

export type SetupStep = 'creating' | 'admitting' | 'opening' | 'boxes' | 'linking';

export interface SecretVoteSetup {
  /** The issue's contract id: the ballot records it as its subject. */
  initiativeId: string;
  /** The community the issue belongs to: its members' ballot papers make the roll. */
  communityId: string;
  title: string;
  /** Who may vote: the community's members the Vote stage lets take part. */
  voters: readonly string[];
  /** The solutions on the ballot, by id. */
  labels: readonly string[];
  credits: number;
  /** Seconds. */
  closesAt: number;
  onStep?: (step: SetupStep) => void;
}

/** How many voters one transaction writes on the roll: each takes the node a moment to hash. */
const ROLL_BATCH = 40;

/**
 * The ballot papers a vote set up now would go by: of the members who may
 * vote, each one's last paper. Members without one are left out.
 */
export function papersFor(papers: CommunityPapers, voters: readonly string[]): BallotPaper[] {
  const last = new Map<string, BallotPaper>();
  for (const p of papers.papers) last.set(p.agent.toLowerCase(), p);
  return voters.map((v) => last.get(v.toLowerCase())).filter((p): p is BallotPaper => p !== undefined);
}

/**
 * Sets up an issue's secret vote on the organizer's own node: the ballot
 * contract, its roll (the ballot papers of the members who may vote, as the
 * community lists them now) and one quadratic poll that closes at `closesAt`.
 * Voting is open from the moment the poll is; the roll is closed with it.
 * Resolves with the link to store on the issue (the caller does that, last,
 * so a setup that failed half-way is never linked).
 */
export async function setUpSecretVote(setup: SecretVoteSetup, serverUrl: string): Promise<BallotLink> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { firstRoundFrom, roundTime, SEAL_MARGIN_SECONDS } = await lib();
  const { chain, sources, boxes } = await ballotNetwork();
  if (setup.labels.length === 0) throw new Error('There is nothing to vote on yet');
  const roll = papersFor(await readPapers(setup.communityId, true), setup.voters);
  if (roll.length < MIN_VOTERS) throw new Error(`A secret vote needs at least ${MIN_VOTERS} voters with a ballot paper`);

  setup.onStep?.('creating');
  const contract = await deploy({ ...SECRET_BALLOT, name: setup.title, args: { title_: setup.title, subject_: setup.initiativeId } });

  setup.onStep?.('admitting');
  for (let i = 0; i < roll.length; i += ROLL_BATCH) {
    const batch = roll.slice(i, i + ROLL_BATCH);
    await write(contract, 'add_voters', { key_xs: batch.map((p) => p.x.toString()), key_ys: batch.map((p) => p.y.toString()) });
  }

  setup.onStep?.('opening');
  const round = firstRoundFrom(chain, setup.closesAt + SEAL_MARGIN_SECONDS);
  const poll = Number(await write(contract, 'open_poll', {
    question: setup.title,
    kind: 'quadratic',
    labels: [...setup.labels],
    credits: setup.credits,
    min_roll: MIN_VOTERS,
    times: [setup.closesAt, roundTime(chain, round) + OPENING_SECONDS],
    timelock: JSON.stringify({ chain, round, sources, boxes }),
    salt: `0x${hex(crypto.getRandomValues(new Uint8Array(32)))}`,
  }));
  if (!Number.isSafeInteger(poll) || poll < 1) throw new Error('The node did not say which poll it opened');
  const link: BallotLink = { contract, server: serverUrl, agent, poll };

  setup.onStep?.('boxes');
  const serving = await askBoxesToServe(link, boxes, FIRST_SERVE_TIMEOUT_MS);
  if (!serving.some(Boolean)) throw new Error('No ballot box agreed to carry this vote. Ask a box steward to allow you as an organizer, then try again.');
  return link;
}
