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
import { voteNow } from '../pathway/voteClock.ts';
import { ballotEnded, ballotStarted } from '../appUpdate';
import { getBallotPapers, registerBallotPaper, type BallotPaper } from './glokiEngageCommunity';
import type { BallotReceipt, BoxAnswer, PassedBallot, Poll, PollRecord, Recount, SealRules } from '../ballot/index.ts';
import { crowd, repeats, rollFrom, type Crowd } from '../ballot/crowd.ts';
import { readNetworkSetting, type BallotNetwork } from '../ballot/setting.ts';
import { settleWithGrace } from '../ballot/settle.ts';
import { MAX_SECRET_SOLUTIONS, MIN_LEFT_SECONDS, SetUpStopped, closeFits, everyBoxAgrees, keepMadeBallot, madeBallot, type BoxSaid, type MadeBallot } from './ballotSetup.ts';

const lib = () => import('../ballot/index.ts');

/** A JSON value kept in localStorage, or `fallback` when there is none or it is not of the expected form. */
function readStored<T>(name: string, fallback: T, fits: (value: unknown) => boolean = (v) => !!v && typeof v === 'object'): T {
  try {
    const value = JSON.parse(localStorage.getItem(name) ?? 'null') as unknown;
    return fits(value) ? (value as T) : fallback;
  } catch {
    return fallback;
  }
}
// A member's ballot paper is looked at on every visit to their community: that takes the identity alone, not the proof system.
const ids = () => import('../ballot/identity.ts');

// ─── The ballot boxes this build of the app trusts ──────────────────────────

const NETWORK_SETTING: string = import.meta.env.VITE_BALLOT_NETWORK ?? '';

/** Whether this build knows any ballot boxes. Without them the app offers no secret vote. */
export const secretVoteAvailable = (): boolean => NETWORK_SETTING.trim() !== '';

let network: Promise<BallotNetwork> | null = null;

/** The setting, checked (ballot/setting.ts). */
function ballotNetwork(): Promise<BallotNetwork> {
  network ??= (async () => {
    if (!secretVoteAvailable()) throw new Error('This app was built without ballot boxes');
    return readNetworkSetting(NETWORK_SETTING, await lib());
  })();
  const asked = network;
  // The library may not have loaded (a lost connection): asked again next time. Kept, that failure would
  // call every vote unsafe and hold Send back for as long as the page is open.
  asked.catch(() => { if (network === asked) network = null; });
  return asked;
}

/**
 * Whether this build can hand a ballot in sealed: two boxes or more with
 * hand-in keys, so that the box a ballot goes through never reads it.
 */
export const sealedHandinAvailable = async (): Promise<boolean> => {
  if (!secretVoteAvailable()) return false;
  const { boxes, keys } = await ballotNetwork();
  return boxes.filter((url) => keys[url]).length >= 2;
};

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

const seenLinks = (): Record<string, BallotLink> => readStored(SEEN_NAME, {});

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
  /** Whether this device would seal a ballot to this poll: its beacon is the app's, its times leave no gap, and nobody is on its roll twice. */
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
  /** When the reading was asked for, in seconds by the corrected clock (voteClock.ts), as a receipt's `sentAt` is. */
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
    const readAt = voteNow() / 1000;
    // One read holds it all: the node limits public reads per network address, and members may share one.
    const vote = (await (publicRead(hostOf(link), link.contract, 'get_vote', { poll_id: link.poll }) as Promise<VoteRecord>).catch((err: unknown) => {
      // A link to a poll the ballot does not hold is a link this app cannot use, not a failed reading.
      if (/Unknown poll/.test(String(err instanceof Error ? err.message : err))) return null;
      throw err;
    }));
    if (!vote || !Array.isArray(vote.commitments)) return { link, subject: '', commitments: [], poll: null, ballots: [], readAt };
    const record = vote.poll;
    const commitments = vote.commitments.map(BigInt);
    let poll: SecretPoll | null;
    try {
      const parsed = pollOf(link.poll, record);
      let safe = true;
      try {
        assertSafeToSeal(parsed.timelock, parsed.closes_at, parsed.opening_ends_at, await sealRules());
      } catch {
        safe = false;
      }
      // The contract refuses a voter twice: a roll that repeats one was made up on the way, to look like more voters than there are.
      if (repeats(commitments)) safe = false;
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
    return { link, subject: vote.subject, commitments, poll, ballots: vote.ballots, readAt };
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
export const resultsAreOut = (poll: SecretPoll, now = voteNow() / 1000): boolean =>
  now >= poll.opensAt && (poll.counted + poll.spoiled >= poll.cast || (now >= poll.openingEndsAt && poll.counted + poll.spoiled > 0));

/** The name of the error a stage change gets while the issue's secret vote is still open or being counted. */
export const SECRET_VOTE_NOT_COUNTED = 'SecretVoteNotCounted';

/** Whether a poll ended without a result: ballots were cast, and none was opened in the time for it. */
export const wentUncounted = (poll: SecretPoll, now = voteNow() / 1000): boolean =>
  now >= poll.openingEndsAt && poll.cast > 0 && poll.counted + poll.spoiled === 0;

// ─── This device's ballot paper ─────────────────────────────────────────────
// One secret per person and browser, kept in localStorage. The key for each
// community is derived from it, so one secret covers every community and
// every vote, and it never leaves the device. What its owner can copy out
// (exportBallotKey) is the key for one community: it votes there and nowhere
// else. Keys brought from the owner's other devices are kept beside the
// secret, each for its community.

const keyName = (agent: string) => `gloki.ballot.key.${agent.toLowerCase()}`;
const broughtName = (agent: string) => `gloki.ballot.keys.${agent.toLowerCase()}`;
const scopesName = (agent: string) => `gloki.ballot.scopes.${agent.toLowerCase()}`;
const receiptsName = (agent: string) => `gloki.ballot.receipts.${agent.toLowerCase()}`;
const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (h) => parseInt(h, 16));
const isSecret = (text: unknown): text is string => typeof text === 'string' && /^[0-9a-f]{64}$/.test(text);

function ownSecret(agent: string): string | null {
  const text = localStorage.getItem(keyName(agent));
  return isSecret(text) ? text : null;
}

/** A key brought from another device: the community it votes in, and the key. */
interface BroughtKey {
  community: string;
  key: string;
}

const broughtKeys = (agent: string): BroughtKey[] =>
  readStored<unknown[]>(broughtName(agent), [], Array.isArray).filter(
    (e): e is BroughtKey => !!e && typeof e === 'object' && typeof (e as BroughtKey).community === 'string' && isSecret((e as BroughtKey).key),
  );

async function deviceSecret(agent: string): Promise<Uint8Array> {
  // The library first: from the look into storage to the write nothing waits, so two screens asking at once get one secret.
  const { newVoterSecret } = await ids();
  const stored = ownSecret(agent);
  if (stored) return unhex(stored);
  localStorage.setItem(keyName(agent), hex(newVoterSecret()));
  // Another tab may have written its own in the same instant: go by what storage holds now.
  return unhex(ownSecret(agent)!);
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

/** A key this device holds for a community, with the commitment of its identity. */
interface HeldKey {
  key: Uint8Array;
  commitment: bigint;
  /** For a key of this device's own secret: which of its papers there it is (0 the first). */
  turn?: number;
}

// Working a key's commitment out takes a few milliseconds each; a page asks many times.
const heldCache = new Map<string, HeldKey>();

/**
 * The keys this device holds for a member in a community: the ones its own
 * secret makes there, and the ones brought from other devices. `turns` is how
 * many of its own to work out: a secret has made no more papers in a
 * community than the member has there, so a caller who knows that number
 * passes it, and a first paper costs one key.
 */
async function heldIn(communityId: string, agent: string, turns = Infinity): Promise<HeldKey[]> {
  const own = ownSecret(agent);
  const brought = broughtKeys(agent).filter((b) => b.community === communityId.toLowerCase());
  if (!own && brought.length === 0) return [];
  const { identityKeyFor, voterIdentityFromKey, commitmentOf, IDENTITIES_PER_GROUP } = await ids();
  const known = (key: Uint8Array, turn?: number): HeldKey => {
    const name = hex(key);
    let held = heldCache.get(name);
    if (!held) {
      held = { key, commitment: commitmentOf(voterIdentityFromKey(key)), ...(turn === undefined ? {} : { turn }) };
      heldCache.set(name, held);
    }
    return held;
  };
  const mine = own ? Array.from({ length: Math.min(turns, IDENTITIES_PER_GROUP) }, (_, turn) => known(identityKeyFor(unhex(own), communityId, turn), turn)) : [];
  return [...mine, ...brought.map((b) => known(unhex(b.key)))];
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
  return (await heldIn(papers.communityId, agent, mine.length)).some((h) => h.commitment === last) ? 'here' : 'elsewhere';
}

/** The name of the error when a member has replaced their ballot paper as often as the community allows. */
export const NO_MORE_PAPERS = 'NoMoreBallotPapers';

/**
 * Registers this device's ballot paper for a community: the member's first
 * (silently, as part of joining), or with `replace` a new one in place of a
 * paper another device holds (their node asks for their passkey). A new paper
 * counts for votes set up from then on. The key is the next one this device's
 * secret has not yet given the community: a device that had a paper there
 * before, and takes one again, offers a new key.
 */
export async function takeBallotPaper(communityId: string, replace = false): Promise<void> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  await deviceSecret(agent);
  const { voterIdentityFromKey } = await ids();
  const papers = (await readPapers(communityId, true)).papers;
  const taken = new Set(papers.map((p) => p.commitment));
  const mine = papers.filter((p) => sameAgent(p.agent, agent)).length;
  const { IDENTITIES_PER_GROUP } = await ids();
  // The community counts a member's papers from all their browsers: at the most it takes, nothing is asked of their passkey.
  const next = mine >= IDENTITIES_PER_GROUP
    ? undefined
    : (await heldIn(communityId, agent, mine + 1)).find((h) => h.turn !== undefined && !taken.has(h.commitment));
  if (!next) {
    const err = new Error('No more ballot papers can be taken in this community');
    err.name = NO_MORE_PAPERS;
    throw err;
  }
  const [x, y] = voterIdentityFromKey(next.key).publicKey;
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
      // Another tab, or the join page, may take it in the same moment: the community then refuses this one, and theirs stands.
      await takeBallotPaper(communityId).catch(async (err: unknown) => {
        if ((await paperPlace(await readPapers(communityId, true), agent)) === 'none') throw err;
      });
      return paperPlace(await readPapers(communityId, true), agent);
    })();
    taking.set(key, going);
    going.catch(() => taking.delete(key));
  }
  return going;
}

/** The key, of those this device holds, behind a ballot paper of the member's that is on this vote's roll. */
async function keyOnRoll(state: SecretBallotState, communityId: string, agent: string, turns?: number): Promise<Uint8Array | null> {
  const held = await heldIn(communityId, agent, turns);
  return held.find((h) => state.commitments.includes(h.commitment))?.key ?? null;
}

const KEY_PREFIX = 'gloki-ballot-key-1.';

/**
 * The key behind this member's ballot paper in a community, as text to carry
 * to another device. Whoever holds it can vote as its owner in this
 * community, and nowhere else: it is not the device's secret. On a vote's page
 * `roll` is its voter list: the key that vote goes by comes first.
 */
export async function exportBallotKey(papers: CommunityPapers, agent: string, roll: readonly bigint[] = []): Promise<string | null> {
  const mine = papers.papers.filter((p) => sameAgent(p.agent, agent)).map((p) => p.commitment);
  const held = await heldIn(papers.communityId, agent, mine.length);
  const onRoll = held.find((h) => mine.includes(h.commitment) && roll.includes(h.commitment));
  if (onRoll) return KEY_PREFIX + hex(onRoll.key);
  // The latest of the member's papers this device holds.
  for (let i = mine.length - 1; i >= 0; i--) {
    const found = held.find((h) => h.commitment === mine[i]);
    if (found) return KEY_PREFIX + hex(found.key);
  }
  return null;
}

/**
 * Takes a ballot key from another device, beside the ones already here: only
 * when it is the key behind one of this member's ballot papers in the
 * community. Says `not-a-key` for text that is not a ballot key, `wrong` for
 * one that is not theirs here, and `other` for one that is theirs and is kept,
 * but goes with another of their papers than the one needed: the one on `roll`
 * (a vote's voter list), or without a roll their latest.
 */
export async function importBallotKey(papers: CommunityPapers, agent: string, text: string, roll?: readonly bigint[]): Promise<'ok' | 'other' | 'not-a-key' | 'wrong'> {
  const body = text.replace(/\s+/g, '');
  const key = body.slice(KEY_PREFIX.length);
  if (!body.startsWith(KEY_PREFIX) || !isSecret(key)) return 'not-a-key';
  const { voterIdentityFromKey, commitmentOf } = await ids();
  const commitment = commitmentOf(voterIdentityFromKey(unhex(key)));
  const mine = papers.papers.filter((p) => sameAgent(p.agent, agent)).map((p) => p.commitment);
  if (!mine.includes(commitment)) return 'wrong';
  const community = papers.communityId.toLowerCase();
  const held = await heldIn(papers.communityId, agent, mine.length);
  if (!held.some((h) => h.commitment === commitment)) {
    localStorage.setItem(broughtName(agent), JSON.stringify([...broughtKeys(agent), { community, key }]));
  }
  return (roll ?? mine.slice(-1)).includes(commitment) ? 'ok' : 'other';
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
  const mine = papers.papers.filter((p) => sameAgent(p.agent, agent));
  if (await keyOnRoll(state, papers.communityId, agent, mine.length)) return 'here';
  return mine.some((p) => state.commitments.includes(p.commitment)) ? 'elsewhere' : 'left-out';
}

/**
 * The roll held against the community's own list of ballot papers, for
 * `members` (the members this device counts as able to vote): how many of
 * them are on it with the paper they hold now, how many entries should not
 * be there, and how many of them are missing from it (`crowd` in
 * `services/ballot/crowd.ts`). The ballot's contract takes its organizer's
 * word for the roll; this is the check on it.
 */
export function crowdOf(state: SecretBallotState, papers: CommunityPapers, members: readonly string[]): Crowd {
  return crowd(state.commitments, papers.papers, members);
}

// ─── One ballot per poll ────────────────────────────────────────────────────
// A member's key is the same in every vote of a community, and a ballot's
// serial number comes from that key and the poll's scope. Two polls with the
// same scope would give two ballots with the same serial number: whoever saw
// both would know one person made them. The scope comes from the issue and the
// poll's number, and the device works it out itself (readSecretBallot), so two
// votes on different issues never share one. Two ballots of the same issue
// would: so the device also remembers every scope it made a ballot for, and
// makes no ballot for a scope it has already used elsewhere.

/** The name of the error when a poll's scope is one this device already made a ballot for in another poll. */
export const SCOPE_REPEATED = 'BallotScopeRepeated';

const usedScopes = (agent: string): Record<string, string> => readStored(scopesName(agent), {});

/** Notes that this device makes a ballot for `scope` in the link's poll; refuses when it made one for that scope in another poll. */
function claimScope(agent: string, link: BallotLink, scope: bigint): void {
  const used = usedScopes(agent);
  const here = receiptKey(link);
  const before = used[scope.toString()];
  if (before !== undefined && before !== here) {
    const err = new Error('This vote repeats the scope of an earlier vote');
    err.name = SCOPE_REPEATED;
    throw err;
  }
  if (before === undefined) localStorage.setItem(scopesName(agent), JSON.stringify({ ...used, [scope.toString()]: here }));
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

const receipts = (agent: string): Record<string, StoredReceipt> => readStored(receiptsName(agent), {});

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

/** How long a ballot a box took may stay off the ledger past the time the boxes named before the member is told it has not arrived. */
export const LEDGER_GRACE_SECONDS = 90;

/**
 * Where this device's ballot stands, from its own receipt and the ballots the page last read:
 * `recorded` (on the ledger), `used` (refused: a ballot from another device stands), `unsent`
 * (made, and no box took it, or only one of two that seal for each other), `held` (the boxes
 * took it and it is not due yet), `late` (the boxes took it and it is not on the ledger in time).
 */
export type BallotStanding = 'recorded' | 'used' | 'unsent' | 'held' | 'late';
export function ballotStanding(mine: MyBallot, readAt: number): BallotStanding {
  if (mine.recorded) return 'recorded';
  if (mine.used) return 'used';
  if (mine.sentAt <= 0) return 'unsent';
  return readAt - Math.max(mine.sentAt, mine.by) < LEDGER_GRACE_SECONDS ? 'held' : 'late';
}

/**
 * Whether a page may tell the member "You voted": their ballot is on the ledger, or a ballot from
 * another device is, or every box took it and none of them is away now. A ballot one box holds
 * for a box that is away reaches the count only if that box comes back in time (release test,
 * 31 December 2026: three people voted and the result read "Nobody voted").
 */
export function ballotIsIn(mine: MyBallot | null, readAt: number, away: readonly string[] | null = []): boolean {
  if (!mine) return false;
  const standing = ballotStanding(mine, readAt);
  // `away` null: the page has not yet heard from the boxes, so a ballot they hold is not called in.
  return standing === 'recorded' || standing === 'used' || (standing === 'held' && away !== null && away.length === 0);
}

/** A ballot code for one box's own page: `opens` when that box can open it and hand it in alone, otherwise it only carries it to the other box. */
export interface HandInCode {
  box: string;
  code: string;
  opens: boolean;
}

/**
 * Every code this device can paste into a box's page for its ballot in the link's poll. With two
 * boxes that seal for each other, each sealed text is listed twice: at the box that carries it
 * (which cannot read it), and at the box it is sealed to (which opens it and hands it in without
 * the other box, and sees the address it came from). Without sealed texts, the plain ballot code
 * at every box. Empty when this device made no ballot there.
 */
export async function handInCodes(link: BallotLink, agent: string): Promise<HandInCode[]> {
  const r = receipts(agent)[receiptKey(link)];
  if (!r) return [];
  const { boxes } = await ballotNetwork();
  if (!r.sealed) return boxes.map((box) => ({ box, code: r.code, opens: true }));
  const { encodePassCode } = await lib();
  const out: HandInCode[] = [];
  for (const [carrier, passed] of Object.entries(r.sealed)) {
    const code = encodePassCode(passed);
    out.push({ box: carrier, code, opens: false }, { box: passed.to, code, opens: true });
  }
  return out;
}

/** How long a box's health page may take to answer before the box counts as away. */
const HEALTH_TIMEOUT_MS = 10_000;

/**
 * The ballot boxes of the build that do not answer now: no answer at all, an answer that is not
 * a box's (the web front's error page), or a box that says it could not start. A box that answers
 * and reports a fault of its own (a beacon behind, say) still takes ballots and is not counted.
 * Asked by a page that shows an open vote, on a timer, the same for every member: it says nothing
 * about who voted. Null when it cannot be told: no box answered at all (this device's own line).
 */
export async function boxesAway(): Promise<string[] | null> {
  const { boxes } = await ballotNetwork();
  // 'away': the box itself failed (no box answer, or one that could not start). 'silent': no answer at all,
  // which a device that is offline or on a weak line gets from every box alike.
  const answers = await Promise.all(boxes.map(async (url): Promise<'up' | 'away' | 'silent'> => {
    try {
      const res = await fetch(new URL('health', url.endsWith('/') ? url : `${url}/`), {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      const body = (await res.json().catch(() => null)) as unknown;
      return !body || typeof body !== 'object' || !('ok' in body) || (body as { start?: unknown }).start === 'failed' ? 'away' : 'up';
    } catch {
      return 'silent';
    }
  }));
  // Nothing can be told unless at least one box answered: then the line works, and a silent box is away.
  if (!answers.includes('up')) return answers.includes('away') ? boxes.filter((_, i) => answers[i] === 'away') : null;
  return boxes.filter((_, i) => answers[i] !== 'up');
}

/**
 * At least how many ballots the boxes took for a closed poll and did not hand in: the most voters
 * any box carried a sealed ballot for (`GET /carried/<contract>/<poll>`, box 1.0.3 on, answered
 * only after the close) less the ballots on the ledger (`cast`). Every voter who gave a box a
 * sealed ballot is one of those on the ledger or one whose ballot was lost, so this never counts
 * too many; ballots handed in by hand without a box carrying them can make it count too few.
 * Null when no box says (an older box, or none answers): then nothing can be said either way.
 */
export async function ballotsLost(link: BallotLink, cast: number): Promise<number | null> {
  const { boxes } = await ballotNetwork();
  const said = await Promise.all(boxes.map(async (url) => {
    try {
      const res = await fetch(new URL(`carried/${link.contract.toLowerCase()}/${link.poll}`, url.endsWith('/') ? url : `${url}/`), {
        cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const { voters } = (await res.json()) as { voters?: unknown };
      return typeof voters === 'number' && Number.isInteger(voters) && voters >= 0 ? voters : null;
    } catch {
      return null;
    }
  }));
  const known = said.filter((n): n is number => n !== null);
  return known.length > 0 ? Math.max(0, Math.max(...known) - cast) : null;
}

/** What this device chose in the link's poll, if it made a ballot there (one number of votes per label). */
export function myChoices(link: BallotLink, agent: string): number[] | null {
  return receipts(agent)[receiptKey(link)]?.choices.map(Number) ?? null;
}

/** The commitment of the ballot this device made for the link's poll, or null. Public once the ballot is on the ledger, and it names the ballot: never show it. */
export const myBallotCommitment = (link: BallotLink, agent: string): string | null => receipts(agent)[receiptKey(link)]?.commitment ?? null;

// ─── Voting ─────────────────────────────────────────────────────────────────

const SERVE_TIMEOUT_MS = 30_000;
/** A box joins the ballot before it answers, which takes a node a while the first time. */
const FIRST_SERVE_TIMEOUT_MS = 180_000;

/**
 * Where no two boxes seal ballots between them: once one box carries a new
 * ballot, how much longer its set-up waits for the others. A box that is down answers at once; one that is slow keeps joining
 * after the set-up stops waiting, and the vote page asks it again.
 */
const OTHER_BOXES_GRACE_MS = 20_000;

/** Asks each box to serve a ballot, each on its own: one answer per box. A box that already does, or whose steward allowed the organizer, answers ok. */
function askEachBox(link: Pick<BallotLink, 'contract' | 'server' | 'agent'>, boxes: readonly string[], timeoutMs: number): Promise<BoxSaid>[] {
  return boxes.map(async (url) => {
      try {
        const res = await fetch(new URL('serve', url.endsWith('/') ? url : `${url}/`), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ contract: link.contract, server: link.server, agent: link.agent }),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(timeoutMs),
        });
        return { ok: res.ok, status: res.status };
      } catch {
        return { ok: false, status: 0 };
      }
  });
}

/** Asks each box to serve a ballot, and waits for every answer. */
function askBoxesToServe(link: Pick<BallotLink, 'contract' | 'server' | 'agent'>, boxes: readonly string[], timeoutMs: number): Promise<boolean[]> {
  return Promise.all(askEachBox(link, boxes, timeoutMs).map((said) => said.then(({ ok }) => ok)));
}

export type VoteStep = 'checking' | 'preparing' | 'sending';

/** The name of the error when the ballot boxes read a vote differently from this device: no ballot is made. */
export const BOXES_DIFFER = 'BallotBoxesDiffer';
/** The name of the error when the boxes could not say how they read the vote: no ballot is made yet. */
export const BOXES_UNCHECKED = 'BallotBoxesUnchecked';

// Remembered by the digest of the vote as this device read it: a reading that differs in anything a
// ballot is made for (the roll's order, the options, the times) is asked about again.
const checked = new Map<string, Promise<'agree' | 'differ' | 'unknown'>>();
const checkKey = (link: BallotLink, digest: string): string => `${link.contract} ${link.poll} ${digest}`.toLowerCase();

// Boxes that did not yet say how they read a vote, by "contract poll", from the last check.
const notReady = new Map<string, string[]>();
// The votes for which every one of those boxes carries the vote and is only still reading it.
const gettingReady = new Set<string>();
const linkKey = (link: BallotLink): string => `${link.contract} ${link.poll}`.toLowerCase();

/**
 * The boxes that had not said how they read this vote when the page last
 * asked (checkWithBoxes): a secret vote waits for them. Their addresses, as
 * the build names them; empty when every box answered or nothing was asked.
 */
export function boxesNotReady(link: BallotLink): string[] {
  return notReady.get(linkKey(link)) ?? [];
}

/**
 * Whether all of them said that they carry the vote and have not read it yet,
 * as in the first seconds of a new vote: it passes by itself, soon. False when
 * one is silent or does not carry it, for then the others change nothing.
 */
export const boxesGettingReady = (link: BallotLink): boolean => gettingReady.has(linkKey(link));

/**
 * Whether the build's boxes can seal a ballot between them (two or more with
 * hand-in keys). Then a secret ballot goes sealed or waits (Eston, 26 December
 * 2026: "Wait for both boxes"): no box alone ever gets one unsealed.
 */
async function sealedNetwork(): Promise<boolean> {
  const { boxes, keys } = await ballotNetwork();
  return boxes.filter((url) => keys[url]).length >= 2;
}

/**
 * How the ballot boxes read this vote, against this device's reading
 * (handin.ts, voteDigest): `agree`, `differ` (one box or more read something
 * else) or `unknown` (a box did not answer). The vote page asks this when it
 * shows an open vote, for every member who opens it, whether or not they vote:
 * so the question tells a box nothing about who is about to vote, and a ballot
 * made later uses the answer already given. An `unknown` is asked again.
 *
 * Where the boxes seal ballots between them, `agree` needs every box: a vote
 * that one box does not carry cannot take a sealed ballot, and a secret
 * ballot is never sent another way (boxesNotReady names the missing ones).
 */
export function checkWithBoxes(state: SecretBallotState): Promise<'agree' | 'differ' | 'unknown'> {
  const { link, poll } = state;
  if (!poll) return Promise.resolve('unknown');
  return (async () => {
    const B = await lib();
    const mine = B.voteDigest(link.contract, poll.poll, B.rollOf(state.commitments).root, state.subject);
    const key = checkKey(link, mine);
    const known = checked.get(key);
    if (known) return known;
    const answer = (async () => {
      const { boxes } = await ballotNetwork();
      // A box that has not been told about this ballot yet has nothing to compare: asked first.
      const carries = await askBoxesToServe(link, boxes, SERVE_TIMEOUT_MS);
      const reading = new Set<string>();
      const digests = await B.boxDigests(boxes, link.contract, link.poll, undefined, (url) => reading.add(url));
      const missing = boxes.filter((_, i) => digests[i] === null);
      notReady.set(linkKey(link), missing);
      // A box that refused to carry the vote says "not ready" of it too: its yes counts, not that alone.
      if (missing.length > 0 && boxes.every((url, i) => digests[i] !== null || (carries[i] && reading.has(url)))) gettingReady.add(linkKey(link));
      else gettingReady.delete(linkKey(link));
      const said = B.agreement(digests, mine);
      return said === 'agree' && missing.length > 0 && (await sealedNetwork()) ? 'unknown' : said;
    })().catch(() => 'unknown' as const);
    checked.set(key, answer);
    void answer.then((a) => { if (a === 'unknown') checked.delete(key); });
    return answer;
  })().catch(() => 'unknown' as const);
}

/**
 * What the boxes already said of this vote (checkWithBoxes, checkWithEveryBox),
 * without asking them: `unknown` when nobody asked, or they could not say. For
 * the moment of voting, when nothing may be asked.
 */
async function boxesSaid(state: SecretBallotState): Promise<'agree' | 'differ' | 'unknown'> {
  const own = await ownReading(state);
  return (own && (await checked.get(checkKey(state.link, own.digest)))) || 'unknown';
}

/** What this device itself works out from a reading of a vote. */
export interface OwnReading {
  /** The vote's digest (handin.ts, voteDigest): two readings of one vote have the same one. */
  digest: string;
  /** The scope the poll must have, from its subject and number. */
  scope: bigint;
}

/** This device's own digest and scope for a reading. Asks nobody. Null for a poll this app cannot read. */
export async function ownReading(state: SecretBallotState): Promise<OwnReading | null> {
  if (!state.poll) return null;
  const { pollScope, rollOf, voteDigest } = await lib();
  return {
    digest: voteDigest(state.link.contract, state.poll.poll, rollOf(state.commitments).root, state.subject),
    scope: pollScope(state.subject, state.link.poll),
  };
}

/** What every box said of one poll: `unreachable` when any of them did not say. */
export type EveryBoxAnswer = 'agree' | 'differ' | 'unreachable';

/**
 * Asks every ballot box how it reads each of these polls of one ballot
 * contract, for the pilot round. Stricter than checkWithBoxes: that one is
 * content with a single box that answers, this one says `agree` only when
 * every box of the build answered with this device's own digest. As there, it
 * is for the moment a page shows an open vote, never for the moment of
 * voting. An `agree` is noted for castSecretVote, which then asks no box again;
 * any other answer takes back what was noted before.
 */
export async function checkWithEveryBox(states: readonly SecretBallotState[]): Promise<EveryBoxAnswer[]> {
  if (states.length === 0) return [];
  const [{ boxDigests }, { boxes }] = await Promise.all([lib(), ballotNetwork()]);
  // A box that has not been told about this ballot yet has nothing to compare: asked first, once for the contract.
  await askBoxesToServe(states[0].link, boxes, SERVE_TIMEOUT_MS);
  return Promise.all(states.map(async (state): Promise<EveryBoxAnswer> => {
    const mine = await ownReading(state);
    if (!state.poll || !mine) return 'unreachable';
    const said = await boxDigests(boxes, state.link.contract, state.link.poll);
    const answer = said.some((d) => d !== null && d !== mine.digest) ? 'differ' : said.length > 0 && said.every((d) => d === mine.digest) ? 'agree' : 'unreachable';
    const key = checkKey(state.link, mine.digest);
    if (answer === 'agree') checked.set(key, Promise.resolve(answer));
    else checked.delete(key);
    return answer;
  }));
}

/**
 * How handing a ballot in went: `sent` (a box said it took it), `kept`
 * (made and kept, not sent, as asked), `failed` (it is kept, and has to go
 * again: a box did not take its part, or no box took it), `closed` (every box
 * that answered says voting has closed: it does not go again)
 * or `used` (the ballot paper had already been used from another device).
 */
export type CastOutcome = 'sent' | 'kept' | 'failed' | 'used' | 'closed';

/** Whether every box that answered says the poll is closed. A box that gave no answer has no say; one that is busy or refuses for another reason has. */
function saidClosed(answers: readonly BoxAnswer[]): boolean {
  const answered = answers.filter((a) => a.ok || !!a.status);
  return answered.length > 0 && answered.every((a) => !a.ok && a.status === 409 && /poll is closed/i.test(a.message));
}

export interface CastOptions {
  /**
   * The ballot leaves this device sealed or not at all (the pilot round).
   * When a box is away or refuses its part, the hand-in is `failed`, and the
   * same sealed texts go again at the next try, also for a ballot sent
   * before. Fails before anything is made in a build without two boxes that
   * have hand-in keys.
   */
  sealedOnly?: boolean;
}

/** How long a sealed ballot waits, each time, before it goes again to a box that was busy (429). */
const BUSY_WAITS_MS = [2_000, 5_000, 10_000];
/** How long a Send waits for another tab's Send of the same ballot: a tab the phone has put to sleep must not block it for good. */
const OTHER_TAB_MS = 180_000;

// Ballots being made or sent on this page, by person and poll: they carry on when their screen is left.
const casting = new Map<string, { outcome: Promise<CastOutcome>; watchers: Set<(step: VoteStep) => void>; step?: VoteStep }>();

/** Runs one Send at a time over all of this browser's tabs, where the browser has Web Locks. */
async function oneTabAtATime<T>(name: string, run: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return run();
  let started = false;
  try {
    return (await locks.request(name, { signal: AbortSignal.timeout(OTHER_TAB_MS) }, () => { started = true; return run(); })) as T;
  } catch (err) {
    // The lock was not given: the look at the receipts just before one is kept (castNow) still stands.
    if (started) throw err;
    return run();
  }
}

/**
 * Makes this member's ballot for the issue's poll and hands it to the ballot
 * boxes. One at a time per person and poll: a second call, from a page that was
 * left and opened again or from another tab, does not make another ballot. It
 * takes the outcome of the first, or hands in the ballot the first one kept
 * (myChoices says what is in it).
 */
export async function castSecretVote(
  state: SecretBallotState,
  communityId: string,
  choices: readonly number[],
  onStep?: (step: VoteStep) => void,
  send = true,
  options: CastOptions = {},
): Promise<CastOutcome> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const name = `gloki.ballot.cast ${agent} ${receiptKey(state.link)}`.toLowerCase();
  const running = casting.get(name);
  if (running) {
    if (onStep) {
      running.watchers.add(onStep);
      if (running.step) onStep(running.step);
    }
    const outcome = await running.outcome;
    // The one under way only made the ballot, and this one is to send it.
    return outcome === 'kept' && send ? castSecretVote(state, communityId, choices, onStep, send, options) : outcome;
  }
  const watchers = new Set(onStep ? [onStep] : []);
  const tell = (step: VoteStep) => {
    const now = casting.get(name);
    if (now) now.step = step;
    watchers.forEach((watch) => watch(step));
  };
  // Until it ends, the page is not reloaded under it, and the browser asks before it is closed (appUpdate.ts).
  ballotStarted();
  const outcome = oneTabAtATime(name, () => castNow(agent, state, communityId, choices, tell, send, options)).finally(() => {
    casting.delete(name);
    ballotEnded();
  });
  casting.set(name, { outcome, watchers });
  return outcome;
}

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
 * no request of this member's next to the ballot's arrival. The boxes get the
 * ballot and nothing else: how they read the vote was asked when the page
 * showed it (checkWithBoxes). When one differed, this fails with BOXES_DIFFER;
 * without their answer, with BOXES_UNCHECKED; nothing is made either way. `communityId` is
 * the community the issue belongs to, as the page knows it: the member's
 * identity is the one for that community.
 *
 * Where the boxes have hand-in keys, the ballot goes sealed to one box and
 * through another, once for each box as the one it goes through: the box that
 * sees this device's address cannot read the ballot, and the box that reads
 * it sees only the other box. The boxes hand ballots in together, so `sent`
 * means a box holds it, not that it is on the ledger yet (myBallot's `by`).
 *
 * A sealed ballot needs both boxes of its way to reach the ledger. When a box
 * does not take its part, the hand-in is `failed` and the ballot is kept, to
 * go again, sealed, at the next try. A box that is only busy is tried a few
 * times first. It never goes to a box unsealed where
 * the build has two boxes with hand-in keys (Eston, 26 December 2026, after
 * his own ballot went to one box unsealed while the other lacked the vote).
 * Only a build with fewer such boxes sends it straight to every box.
 */
async function castNow(
  agent: string,
  state: SecretBallotState,
  communityId: string,
  choices: readonly number[],
  onStep: (step: VoteStep) => void,
  send: boolean,
  { sealedOnly: asked = false }: CastOptions,
): Promise<CastOutcome> {
  const { link, poll } = state;
  if (!poll) throw new Error('This ballot has no poll this app can read');
  let kept: StoredReceipt | undefined = receipts(agent)[receiptKey(link)];
  const B = await lib();
  const { makeBallot, encodeBallotCode, encodePassCode, passBallot, rollOf, sealForBox, voterIdentityFromKey, submitBallotCode, toHex } = B;
  const { boxes, keys } = await ballotNetwork();
  const openers = boxes.filter((url) => keys[url]);
  // Where the build's boxes can seal a ballot between them, it goes sealed or not at all, for every vote
  // (Eston, 26 December 2026): a box that is away makes the ballot wait, never go to one box unsealed.
  const sealedOnly = asked || openers.length >= 2;
  if (sealedOnly && openers.length < 2) throw new Error('This build has no two ballot boxes to seal a ballot between');
  /** The ballot sealed to the box after `carrier` among those with a key. */
  const sealedPast = (carrier: string, text: string) => {
    const to = openers[(openers.indexOf(carrier) + 1) % openers.length];
    return sealForBox(link.contract, link.poll, to, keys[to], text);
  };
  let code = kept?.code;
  if (!kept) {
    onStep('checking');
    const key = await keyOnRoll(state, communityId, agent);
    if (!key) throw new Error('This device holds no ballot paper for this vote');
    const roll = rollOf(state.commitments);
    // The scope comes from what the ballot is about and the poll's number: one that differs was not made by the contract.
    const refuse = (name: string, message: string) => Object.assign(new Error(message), { name });
    if (poll.poll.scope !== B.pollScope(state.subject, link.poll)) throw refuse(BOXES_DIFFER, 'This poll\'s scope is not its own');
    // The boxes read the vote from the organizer's node too. A node that told this device something else than
    // the boxes could pick its ballot out where it lands: so no ballot unless both boxes agreed. They are not asked now, only when the page shows the vote. A box that
    // differs can block votes this way; it cannot get a ballot made for a vote shown to one member alone.
    const agreed = await boxesSaid(state);
    if (agreed === 'differ') throw refuse(BOXES_DIFFER, 'The ballot boxes read this vote differently from this page');
    if (agreed === 'unknown') throw refuse(BOXES_UNCHECKED, 'The ballot boxes could not say how they read this vote');
    onStep('preparing');
    claimScope(agent, link, poll.poll.scope);
    const identity = voterIdentityFromKey(key);
    const { ballot, receipt } = await makeBallot({ identity, roll, poll: poll.poll, choices: choices.map(BigInt), artifacts: artifacts(), rules: await sealRules(), now: voteNow() / 1000 });
    code = encodeBallotCode(link.contract, ballot);
    // Sealed once for each box it goes through, and kept: a second try sends the same texts, so a box that
    // has one already does not count it as another ballot. With a ticket (handin.ts): a carrier takes no
    // sealed text that does not show it comes from someone on the roll, one per voter. One ticket per
    // carrier, for its own text alone (ticketsFor): a ticket naming both texts would let a box tie the
    // ballot sealed to it, which arrives through the other box, to the address that sent the ticket.
    let sealed: Record<string, PassedBallot> | undefined;
    if (openers.length >= 2) {
      const scope = B.ticketScope(poll.poll.scope);
      sealed = await B.ticketsFor(
        Object.fromEntries(openers.map((carrier) => [carrier, sealedPast(carrier, code!)])),
        (message) => B.proveMembership({ identity, roll, message, scope, artifacts: artifacts() }),
      );
    }
    // For handing in by hand: one of them, for the page of the box that passes it on and cannot read it.
    const passAt = sealed ? openers[Math.floor(Math.random() * openers.length)] : undefined;
    // Another tab may have made one meanwhile, where the browser has no locks: that one stands, and this one is dropped unsent.
    kept = receipts(agent)[receiptKey(link)];
    if (kept) code = kept.code;
    // Kept before it is sent: one person has one ballot per poll, so a second try must send this same one.
    else saveReceipt(agent, link, {
      ...storedReceipt(receipt, toHex(ballot.commitment), code),
      ...(sealed && passAt ? { sealed, passAt, pass: encodePassCode(sealed[passAt]) } : {}),
    });
  }
  if (!send) return 'kept';
  onStep('sending');
  // Two boxes with keys or more: through each, sealed to the next. Otherwise straight to every box, as a box without a key expects.
  const sealedWay = openers.length >= 2 && (sealedOnly || !(kept && (kept.sentAt ?? 0) > 0));
  const envelopes = receipts(agent)[receiptKey(link)]?.sealed ?? {};
  let answers: BoxAnswer[];
  if (sealedWay) {
    const texts = openers.map((carrier) => envelopes[carrier] ?? sealedPast(carrier, code!));
    answers = await Promise.all(openers.map((carrier, i) => passBallot(carrier, texts[i])));
    // A box that only just started, or has much to do, says so (429): the same text goes to it again after a short wait.
    for (const wait of BUSY_WAITS_MS) {
      if (!answers.some((a) => a.status === 429)) break;
      await new Promise((done) => setTimeout(done, wait));
      answers = await Promise.all(answers.map((a, i) => (a.status === 429 ? passBallot(openers[i], texts[i]) : a)));
    }
  } else {
    answers = await submitBallotCode(boxes, code!);
  }
  if (saidClosed(answers)) return 'closed';
  // A box that is away, or refuses its part, leaves the others holding what they cannot finish alone:
  // then the ballot goes to every box unsealed as well. Not when a box is only busy (429): anyone can
  // make a box busy, and must not be able to make devices give up the sealed way by that. A ballot that
  // only goes sealed has failed then too: a box that did not take its part leaves it one way in, not two.
  const away = (a: BoxAnswer) => !a.ok && (sealedOnly || a.status !== 429) && !/already voted|closed/i.test(a.message);
  if (sealedWay && answers.some(away)) {
    // One box alone could otherwise get a ballot unsealed by refusing its part. A box that did take its part
    // keeps it, so the ballot may yet arrive; sending the same texts again changes nothing there.
    if (sealedOnly) return 'failed';
    answers.push(...(await submitBallotCode(boxes, code!)));
  }
  const now = receipts(agent)[receiptKey(link)];
  if (answers.some((a) => a.ok)) {
    const sentAt = Math.floor(voteNow() / 1000);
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
  return saidClosed(answers) ? 'closed' : 'failed';
}

const storedReceipt = (receipt: BallotReceipt, commitment: string, code: string): StoredReceipt => ({
  commitment,
  choices: receipt.choices.map(String),
  salt: hex(receipt.salt),
  code,
  sentAt: 0,
});

// ─── Counting ───────────────────────────────────────────────────────────────

/**
 * Ballots per read. An unsigned read may use 10,000,000 gas on an ibc-go node (`PublicGasLimit`): about 130
 * ballots of the usual size, and fewer of the largest a voter can hand in. 50 of those still fit.
 */
const PAGE_SIZE = 50;
const BATCH_SIZE = 50;

/**
 * Opens a closed poll's ballots, as any member may: the boxes do this on their
 * own, so this is for when they have not. Resolves with how many were opened.
 */
export async function countPoll(link: BallotLink, poll: SecretPoll): Promise<number> {
  const { fetchRoundSignature, openBallots, openValues } = await lib();
  const { sources } = await ballotNetwork();
  const signature = await fetchRoundSignature({ ...poll.poll.timelock, sources });
  const host = hostOf(link);
  const { openings } = await openBallots(poll.poll, await ledgerBallots(link, poll.id), signature);
  for (let i = 0; i < openings.length; i += BATCH_SIZE) {
    await write(link.contract, 'open_ballots', openValues(poll.id, openings.slice(i, i + BATCH_SIZE)), { guest: { host, ...SECRET_BALLOT } });
  }
  forget(link);
  return openings.length;
}

/** Ballots of a poll as the ledger lists them, page by page. Every reader makes these same reads. */
async function ledgerBallots(link: BallotLink, pollId: number) {
  const { castBallotsOf } = await lib();
  const out = [];
  for (let first = 1; ; first += PAGE_SIZE) {
    const page = (await publicRead(hostOf(link), link.contract, 'get_ballots', { poll_id: pollId, first, limit: PAGE_SIZE })) as Parameters<typeof castBallotsOf>[0];
    out.push(...castBallotsOf(page, first));
    if (page.length < PAGE_SIZE) return out;
  }
}

const recounts = new Map<string, Promise<Recount>>();

const RECOUNTS_NAME = 'gloki.ballot.recounts';

/** The name of the error when the ledger moved on while a count was checked: nothing is wrong, and the next reading is counted. */
const COUNT_MOVED_ON = 'BallotCountMovedOn';

/**
 * Counts a finished poll again on this device, from the ledger's ballots and
 * the round's signature: every ballot's proof, one per serial number, and the
 * totals (tally.ts, recount). The organizer's node is asked what it shows
 * everyone; it is not trusted for the result. Once per result and device: a
 * verdict is kept for all that was shown of the vote (the roll, the poll, its
 * ballots and totals), so a node that shows anything else later is checked again.
 */
export async function recountPoll(state: SecretBallotState): Promise<Recount> {
  const { link, poll } = state;
  if (!poll) throw new Error('This ballot has no poll this app can read');
  const [{ recount, rollOf, fetchRoundSignature }, { digestOf }] = await Promise.all([lib(), import('../ballot/encoding.ts')]);
  const shown = [state.commitments, state.ballots, poll.poll, poll.totals, poll.cast, poll.counted, poll.spoiled];
  const key = `${shareKey(link)}/${digestOf(shown)}`;
  let going = recounts.get(key);
  const done = readStored<Record<string, Recount>>(RECOUNTS_NAME, {})[key];
  if (!going && done) going = Promise.resolve(done);
  if (!going) {
    going = (async () => {
      const [{ sources }, verificationKey] = await Promise.all([ballotNetwork(), import('../ballot/semaphore-16.json').then((m) => m.default)]);
      const signature = await fetchRoundSignature({ ...poll.poll.timelock, sources });
      const reported = { totals: poll.totals.map(BigInt), counted: poll.counted, spoiled: poll.spoiled };
      const ballots = await ledgerBallots(link, poll.id);
      // While ballots may still be opened, the list can be newer than the totals it is held against.
      const opened = ballots.filter((b) => b.state !== 0).length;
      if (opened > poll.counted + poll.spoiled) {
        const now = (await readSecretBallot(link, true)).poll;
        if (now && now.counted + now.spoiled > poll.counted + poll.spoiled) throw Object.assign(new Error('More ballots were opened meanwhile'), { name: COUNT_MOVED_ON });
      }
      let root: bigint;
      try {
        root = rollOf(state.commitments).root;
      } catch {
        return { agrees: false, ballots: 0 }; // not a roll the contract can hold
      }
      const found = await recount(poll.poll, ballots, signature, reported, { root, verificationKey });
      // A verdict that says something is wrong is not kept: it is worth the work of looking again at the next visit.
      if (found.agrees) {
        try {
          localStorage.setItem(RECOUNTS_NAME, JSON.stringify({ ...readStored<Record<string, Recount>>(RECOUNTS_NAME, {}), [key]: found }));
        } catch {
          // Not kept: the next visit counts again.
        }
      }
      return found;
    })();
    recounts.set(key, going);
    going.catch(() => recounts.delete(key));
  }
  return going;
}

/** A finished poll's count, made from its ballots alone. */
export interface HereCount {
  /** One total per label. */
  totals: number[];
  cast: number;
  counted: number;
  spoiled: number;
}

/**
 * Opens every ballot of a poll on this device and counts them, whatever the
 * ledger says of its own count; only a ballot that its voter alone could open,
 * by hand, is taken as the ledger counted it (tally.ts, countAll). Unsigned
 * reads only: works with no session. Fails (`too-early`) before the poll's
 * round is out. Whether the ballots' proofs hold and the ledger agrees is
 * recountPoll's to say.
 */
export async function countHere(state: SecretBallotState): Promise<HereCount> {
  const { link, poll } = state;
  if (!poll) throw new Error('This ballot has no poll this app can read');
  const { countAll, fetchRoundSignature } = await lib();
  const { sources } = await ballotNetwork();
  const signature = await fetchRoundSignature({ ...poll.poll.timelock, sources });
  const ballots = await ledgerBallots(link, poll.id);
  const reported = { totals: poll.totals.map(BigInt), counted: poll.counted, spoiled: poll.spoiled };
  const { totals, counted, spoiled } = await countAll(poll.poll, ballots, signature, reported);
  return { totals: totals.map(Number), cast: ballots.length, counted, spoiled };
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
 * vote, each one's current paper. Members without one are left out.
 */
export function papersFor(papers: CommunityPapers, voters: readonly string[]): CommunityPapers['papers'] {
  return rollFrom(papers.papers, voters);
}

/** The ballot an unfinished set-up left, when it still fits: this organizer's own, with the voter list one made now would have. */
async function madeBefore(setup: SecretVoteSetup, server: string, agent: string, roll: readonly bigint[]): Promise<MadeBallot | null> {
  const made = madeBallot(setup.initiativeId, agent);
  if (!made || made.server !== server) return null;
  try {
    const host = { server, agent };
    const [subject, held] = (await Promise.all([
      publicRead(host, made.contract, 'subject'),
      publicRead(host, made.contract, 'get_roll_commitments'),
    ])) as [string, (string | bigint)[]];
    return subject === setup.initiativeId && held.length === roll.length && held.every((c, i) => BigInt(c) === roll[i]) ? made : null;
  } catch (err) {
    console.error('The ballot made before could not be read, so a new one is made:', err);
    return null;
  }
}

/** The poll an unfinished set-up already opened with these very terms, or null. */
async function openedBefore(made: MadeBallot, setup: SecretVoteSetup, timelock: string): Promise<number | null> {
  const host = { server: made.server, agent: made.agent };
  const last = Number(await publicRead(host, made.contract, 'poll_count'));
  if (!(last >= 1)) return null;
  const p = (await publicRead(host, made.contract, 'get_poll', { poll_id: last })) as PollRecord;
  const same = p.kind === 'quadratic' && Number(p.closes_at) === setup.closesAt && Number(p.credits) === setup.credits &&
    p.timelock === timelock && p.labels.length === setup.labels.length && p.labels.every((label, i) => label === setup.labels[i]);
  return same ? last : null;
}

/**
 * Sets up an issue's secret vote on the organizer's own node: the ballot
 * contract, its roll (the ballot papers of the members who may vote, as the
 * community lists them now) and one quadratic poll that closes at `closesAt`.
 * Voting is open from the moment the poll is; the roll is closed with it.
 * Resolves with the link to store on the issue (the caller does that, last,
 * so a setup that failed half-way is never linked).
 *
 * The poll is opened only once the boxes agreed to carry the ballot: every one
 * of them where they seal ballots between them (a ballot goes sealed between two
 * boxes or waits), else one. What was made is kept on this device until the
 * caller has linked it (keepMadeBallot), and the next try goes on with it.
 */
export async function setUpSecretVote(setup: SecretVoteSetup, serverUrl: string): Promise<BallotLink> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { firstRoundFrom, roundTime, SEAL_MARGIN_SECONDS } = await lib();
  const { chain, sources, boxes } = await ballotNetwork();
  if (setup.labels.length === 0) throw new Error('There is nothing to vote on yet');
  if (setup.labels.length > MAX_SECRET_SOLUTIONS) throw new SetUpStopped('tooMany', `A secret ballot holds at most ${MAX_SECRET_SOLUTIONS} solutions`);
  const roll = papersFor(await readPapers(setup.communityId, true), setup.voters);
  if (roll.length < MIN_VOTERS) throw new Error(`A secret vote needs at least ${MIN_VOTERS} voters with a ballot paper`);

  const before = await madeBefore(setup, serverUrl, agent, roll.map((p) => p.commitment));
  if (!before) setup.onStep?.('creating');
  const contract = before?.contract ?? await deploy({ ...SECRET_BALLOT, name: setup.title, args: { title_: setup.title, subject_: setup.initiativeId } });
  const host = { contract, server: serverUrl, agent };
  // The boxes are asked now, while the roll is written: joining the ballot is what takes a
  // box long, and it needs only the contract. A box reads the poll and roll on its own rounds afterwards.
  const asked = askEachBox(host, boxes, FIRST_SERVE_TIMEOUT_MS);

  if (!before) {
    setup.onStep?.('admitting');
    for (let i = 0; i < roll.length; i += ROLL_BATCH) {
      const batch = roll.slice(i, i + ROLL_BATCH);
      await write(contract, 'add_voters', { key_xs: batch.map((p) => p.x.toString()), key_ys: batch.map((p) => p.y.toString()) });
    }
    keepMadeBallot(setup.initiativeId, agent, { ...host, closesAt: null });
  }

  setup.onStep?.('boxes');
  if (await sealedNetwork()) {
    await everyBoxAgrees(boxes, asked, (url) => askEachBox(host, [url], SERVE_TIMEOUT_MS)[0]);
  } else {
    // A ballot goes to each box on its own: one is enough to start, and the others get a short while more.
    const serving = await settleWithGrace(asked.map((said) => said.then(({ ok }) => ok)), 1, OTHER_BOXES_GRACE_MS);
    if (!serving.some(Boolean)) await everyBoxAgrees(boxes, asked, (url) => askEachBox(host, [url], SERVE_TIMEOUT_MS)[0]);
  }

  setup.onStep?.('opening');
  if (!closeFits(setup.closesAt, voteNow(), MIN_LEFT_SECONDS)) throw new SetUpStopped('tooSoon', 'Too little time is left to vote');
  const round = firstRoundFrom(chain, setup.closesAt + SEAL_MARGIN_SECONDS);
  const timelock = JSON.stringify({ chain, round, sources, boxes });
  const poll = (before && (await openedBefore(before, setup, timelock))) ?? Number(await write(contract, 'open_poll', {
    question: setup.title,
    kind: 'quadratic',
    labels: [...setup.labels],
    credits: setup.credits,
    min_roll: MIN_VOTERS,
    times: [setup.closesAt, roundTime(chain, round) + OPENING_SECONDS],
    timelock,
  }));
  if (!Number.isSafeInteger(poll) || poll < 1) throw new Error('The node did not say which poll it opened');
  keepMadeBallot(setup.initiativeId, agent, { ...host, closesAt: setup.closesAt });
  return { ...host, poll };
}

export interface TwoPollSetup {
  /** What the ballot is about: the round's issue. */
  subject: string;
  /** The community the issue belongs to: its members' ballot papers make the roll. */
  communityId: string;
  title: string;
  /** Who may vote: a round takes every member with a ballot paper. */
  voters: readonly string[];
  /** The choices, the same on both polls. */
  labels: readonly string[];
  /** The two polls' methods, in order: poll 1, then poll 2. */
  kinds: readonly ['approval', 'quadratic'] | readonly ['quadratic', 'approval'];
  /** For the quadratic poll. */
  credits: number;
  /** Seconds: both polls close then. */
  closesAt: number;
}

/**
 * Sets up a pilot round's ballot on the organizer's own node: one contract,
 * one roll (as setUpSecretVote writes it) and two polls on the same labels,
 * opened back to back with one closing time and one round to seal to.
 * Resolves with the contract's id once both are open and every ballot box
 * serves it: a device votes only when all of them agree with it. The caller
 * then links it from the issue, so a setup that failed half-way is never linked.
 */
export async function setUpTwoPolls(setup: TwoPollSetup, serverUrl: string): Promise<string> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { firstRoundFrom, roundTime, SEAL_MARGIN_SECONDS } = await lib();
  const { chain, sources, boxes } = await ballotNetwork();
  if (setup.labels.length === 0) throw new Error('There is nothing to vote on yet');
  const roll = papersFor(await readPapers(setup.communityId, true), setup.voters);
  if (roll.length < MIN_VOTERS) throw new Error(`A secret vote needs at least ${MIN_VOTERS} voters with a ballot paper`);

  const contract = await deploy({ ...SECRET_BALLOT, name: setup.title, args: { title_: setup.title, subject_: setup.subject } });
  // Asked now, while the roll and polls are written (as in setUpSecretVote). A round needs every box.
  const asked = askBoxesToServe({ contract, server: serverUrl, agent }, boxes, FIRST_SERVE_TIMEOUT_MS);
  for (let i = 0; i < roll.length; i += ROLL_BATCH) {
    const batch = roll.slice(i, i + ROLL_BATCH);
    await write(contract, 'add_voters', { key_xs: batch.map((p) => p.x.toString()), key_ys: batch.map((p) => p.y.toString()) });
  }

  const round = firstRoundFrom(chain, setup.closesAt + SEAL_MARGIN_SECONDS);
  const times = [setup.closesAt, roundTime(chain, round) + OPENING_SECONDS];
  const timelock = JSON.stringify({ chain, round, sources, boxes });
  for (const [i, kind] of setup.kinds.entries()) {
    const poll = Number(await write(contract, 'open_poll', {
      question: setup.title,
      kind,
      labels: [...setup.labels],
      credits: kind === 'quadratic' ? setup.credits : 0,
      min_roll: MIN_VOTERS,
      times,
      timelock,
    }));
    if (poll !== i + 1) throw new Error('The node did not open the round\'s two polls in order');
  }

  const serving = await asked;
  if (!serving.every(Boolean)) throw new Error('Not every ballot box agreed to carry this vote. Ask the box stewards to allow you as an organizer, then try again.');
  return contract;
}
