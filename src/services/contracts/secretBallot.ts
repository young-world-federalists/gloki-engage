// An issue's secret vote: SecretBallot.sol, deployed by the issue's organizer
// on their own node and made public. The issue points to it with one property
// (`secret_ballot`), so nothing about the issue contract changes.
//
// What happens where:
//   - The roll and the poll are read from the organizer's public copy. Every
//     reader asks the same questions: no request names the member who asks,
//     or anything of theirs (README, "What the organizer's node sees").
//   - A member enrols in their own name (a signed action, with their passkey):
//     that puts one "ballot paper" on the roll for the device they enrol on.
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
import type { BallotReceipt, BeaconChain, BoxAnswer, PassedBallot, Poll, PollRecord, SealRules } from '../ballot/index.ts';

const lib = () => import('../ballot/index.ts');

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
  /** Seconds: members take ballot papers until then; from then on they vote, and no more papers are given out. */
  votingOpensAt: number;
  /** Seconds: a list of ballot papers read from then on, with enough papers on it, is the final one. */
  listFinalAt: number;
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
  /** Agents on the roll, in the order they enrolled. */
  members: string[];
  /** Each one's identity commitment, in the same order. */
  commitments: bigint[];
  /** Everyone the organizer put on the voter list. */
  admitted: string[];
  /** The link's poll; null when this app cannot read it. */
  poll: SecretPoll | null;
  /** The commitment of every ballot on the ledger for that poll. */
  ballots: string[];
  /** When the reading was asked for, in seconds by this device's clock. */
  readAt: number;
}

/** Whether ballot papers are still given out, as far as this device can tell: the contract decides. */
export const papersAreOut = (state: SecretBallotState, now = Date.now() / 1000): boolean =>
  !!state.poll && !(now >= state.poll.votingOpensAt && state.members.length >= state.poll.minRoll);

/**
 * Whether voting is open and the list of ballot papers is final: the list was
 * read after the poll's time for voting, with the voters it asks for on it.
 * From then to the close the contract takes no one new, so every ballot of the
 * poll is made for the same list, and the list a ballot names says nothing
 * about when it was made.
 */
export const votingIsOpen = (state: SecretBallotState): boolean =>
  !!state.poll && state.readAt >= state.poll.listFinalAt && state.members.length >= state.poll.minRoll;

const SHARE_MS = 3000;

/** `get_vote`'s reply. */
interface VoteRecord {
  subject: string;
  voters: string[];
  commitments: string[];
  admitted: string[];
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
    const { pollOf, opensAt, assertSafeToSeal, VOTING_MARGIN_SECONDS } = await lib();
    const readAt = Date.now() / 1000;
    // One read holds it all: the node limits public reads per network address, and members may share one.
    const vote = (await (publicRead(hostOf(link), link.contract, 'get_vote', { poll_id: link.poll }) as Promise<VoteRecord>).catch((err: unknown) => {
      // A link to a poll the ballot does not hold is a link this app cannot use, not a failed reading.
      if (/Unknown poll/.test(String(err instanceof Error ? err.message : err))) return null;
      throw err;
    }));
    if (!vote) return { link, subject: '', members: [], commitments: [], admitted: [], poll: null, ballots: [], readAt };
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
        votingOpensAt: parsed.voting_opens_at,
        // The contract goes by its host's clock: someone who took a paper in the last second by that clock must be on the list read.
        listFinalAt: parsed.voting_opens_at + VOTING_MARGIN_SECONDS,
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
    return { link, subject: vote.subject, members: vote.voters, commitments: vote.commitments.map(BigInt), admitted: vote.admitted, poll, ballots: vote.ballots, readAt };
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
// One secret per person and browser, kept in localStorage. Every roll's
// identity is derived from it, so one secret covers every vote. It never
// leaves the device unless its owner copies it out (exportBallotKey). Keys
// brought from the owner's other devices are kept beside it, never over it.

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
  const { newVoterSecret } = await lib();
  const secret = newVoterSecret();
  localStorage.setItem(keyName(agent), hex(secret));
  return secret;
}

/** The secret, of those this device holds, behind the member's ballot paper on this roll. */
async function secretOnRoll(state: SecretBallotState, agent: string): Promise<Uint8Array | null> {
  const index = state.members.findIndex((m) => sameAgent(m, agent));
  if (index < 0) return null;
  const own = ownSecret(agent);
  const held = [...(own ? [own] : []), ...broughtSecrets(agent)];
  if (held.length === 0) return null;
  const { voterIdentityFor, commitmentOf } = await lib();
  for (const text of held) {
    const secret = unhex(text);
    if (commitmentOf(voterIdentityFor(secret, state.link.contract)) === state.commitments[index]) return secret;
  }
  return null;
}

const KEY_PREFIX = 'gloki-ballot-key-1.';

/** The key behind this member's ballot paper on a roll, as text to carry to another device. Whoever holds it can vote as its owner. */
export async function exportBallotKey(state: SecretBallotState, agent: string): Promise<string | null> {
  const secret = await secretOnRoll(state, agent);
  return secret ? KEY_PREFIX + hex(secret) : null;
}

/**
 * Takes a ballot key from another device, beside the ones already here: only
 * when it is the key behind this member's ballot paper on this roll. Says
 * `not-a-key` for text that is not a ballot key, `wrong` for one that is not theirs here.
 */
export async function importBallotKey(state: SecretBallotState, agent: string, text: string): Promise<'ok' | 'not-a-key' | 'wrong'> {
  const body = text.replace(/\s+/g, '');
  const secret = body.slice(KEY_PREFIX.length);
  if (!body.startsWith(KEY_PREFIX) || !isSecret(secret)) return 'not-a-key';
  const index = state.members.findIndex((m) => sameAgent(m, agent));
  const { voterIdentityFor, commitmentOf } = await lib();
  if (index < 0 || commitmentOf(voterIdentityFor(unhex(secret), state.link.contract)) !== state.commitments[index]) return 'wrong';
  const brought = broughtSecrets(agent);
  if (secret !== ownSecret(agent) && !brought.includes(secret)) localStorage.setItem(broughtName(agent), JSON.stringify([...brought, secret]));
  return 'ok';
}

/**
 * Where a member stands on a roll:
 * - `here`: on the roll, with a ballot paper this device holds;
 * - `elsewhere`: on the roll, with a ballot paper this device does not hold;
 * - `admitted`: may enrol;
 * - `not-admitted`: the organizer has not put them on the voter list.
 */
export type Enrolment = 'here' | 'elsewhere' | 'admitted' | 'not-admitted';

export async function enrolmentOf(state: SecretBallotState, agent: string): Promise<Enrolment> {
  if (state.members.some((m) => sameAgent(m, agent))) return (await secretOnRoll(state, agent)) ? 'here' : 'elsewhere';
  return state.admitted.some((a) => sameAgent(a, agent)) ? 'admitted' : 'not-admitted';
}

/** The name of the error a member gets who asks for a ballot paper after voting has opened. */
export const PAPERS_CLOSED = 'BallotPapersClosed';

/**
 * Puts this device's ballot paper on the roll, in the member's own name (their
 * node asks for their passkey). Once voting has opened the contract gives out
 * no more: the error is then named PAPERS_CLOSED.
 */
export async function enrol(link: BallotLink): Promise<void> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { voterIdentityFor, enrolValues } = await lib();
  const identity = voterIdentityFor(await deviceSecret(agent), link.contract);
  try {
    await write(link.contract, 'enroll', enrolValues(identity), { guest: { host: hostOf(link), ...SECRET_BALLOT } });
  } catch (err) {
    if (/the roll is closed/i.test(err instanceof Error ? err.message : String(err))) {
      const closed = new Error('Voting has opened: no more ballot papers are given out', { cause: err });
      closed.name = PAPERS_CLOSED;
      throw closed;
    }
    throw err;
  } finally {
    forget(link);
  }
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
  /** How many ballot papers the list held that the ballot was made for. */
  rollSize?: number;
}

/**
 * Whether a kept ballot can no longer go in: it was made for a list of ballot
 * papers that grew afterwards (this device's clock ran ahead of the vote's),
 * and the contract takes ballots for the final list only. Such a ballot never
 * reached the ledger, so its owner's ballot paper is unused: they vote again.
 */
const outdated = (state: SecretBallotState, r: StoredReceipt): boolean =>
  r.rollSize !== undefined && r.rollSize !== state.members.length && !state.ballots.includes(r.commitment) &&
  !!state.poll && Date.now() / 1000 < state.poll.closesAt;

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
  if (!r || outdated(state, r)) return null;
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
 * no request of this member's next to the ballot's arrival.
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
  choices: readonly number[],
  onStep?: (step: VoteStep) => void,
  send = true,
): Promise<CastOutcome> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { link, poll } = state;
  if (!poll) throw new Error('This ballot has no poll this app can read');
  const before = receipts(agent)[receiptKey(link)];
  const kept = before && !outdated(state, before) ? before : undefined;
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
    // Only for the final list of ballot papers: a ballot made for an earlier one would be dated by it.
    if (!votingIsOpen(state)) throw new Error('Voting has not opened yet');
    onStep?.('preparing');
    const secret = await secretOnRoll(state, agent);
    if (!secret) throw new Error('This device holds no ballot paper for this vote');
    const { ballot, receipt } = await makeBallot({
      identity: voterIdentityFor(secret, link.contract),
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
      rollSize: state.members.length,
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
  const away = (a: BoxAnswer) => !a.ok && a.status !== 429 && !/already voted|closed|not opened/i.test(a.message);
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
  title: string;
  /** Who may enrol: the community's members. */
  voters: readonly string[];
  /** The solutions on the ballot, by id. */
  labels: readonly string[];
  credits: number;
  /** Seconds: members take ballot papers until then, and vote from then on. */
  votingOpensAt: number;
  /** Seconds. */
  closesAt: number;
  minRoll: number;
  onStep?: (step: SetupStep) => void;
}

/**
 * Sets up an issue's secret vote on the organizer's own node: the ballot
 * contract, its voter list and one quadratic poll in which voting opens at
 * `votingOpensAt` and closes at `closesAt`.
 * Resolves with the link to store on the issue (the caller does that, last,
 * so a setup that failed half-way is never linked).
 */
export async function setUpSecretVote(setup: SecretVoteSetup, serverUrl: string): Promise<BallotLink> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { firstRoundFrom, roundTime, SEAL_MARGIN_SECONDS } = await lib();
  const { chain, sources, boxes } = await ballotNetwork();
  if (setup.labels.length === 0) throw new Error('There is nothing to vote on yet');
  if (!Number.isSafeInteger(setup.minRoll) || setup.minRoll < MIN_VOTERS) throw new Error(`A secret vote needs at least ${MIN_VOTERS} voters`);
  if (!(setup.votingOpensAt < setup.closesAt)) throw new Error('Voting must open before it closes');

  setup.onStep?.('creating');
  const contract = await deploy({ ...SECRET_BALLOT, name: setup.title, args: { title_: setup.title, subject_: setup.initiativeId, open_to_all: false } });

  setup.onStep?.('admitting');
  await write(contract, 'admit', { agents: [...setup.voters] });

  setup.onStep?.('opening');
  const round = firstRoundFrom(chain, setup.closesAt + SEAL_MARGIN_SECONDS);
  const poll = Number(await write(contract, 'open_poll', {
    question: setup.title,
    kind: 'quadratic',
    labels: [...setup.labels],
    credits: setup.credits,
    min_roll: setup.minRoll,
    times: [setup.votingOpensAt, setup.closesAt, roundTime(chain, round) + OPENING_SECONDS],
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

/** Adds members to a ballot's voter list (people who joined the community after the vote was set up). */
export async function admitVoters(link: BallotLink, agents: readonly string[]): Promise<void> {
  await write(link.contract, 'admit', { agents: [...agents] });
  forget(link);
}

/** The members of `agents` the ballot's voter list does not hold yet. */
export const notYetAdmitted = (state: SecretBallotState, agents: readonly string[]): string[] =>
  agents.filter((agent) => !state.admitted.some((a) => sameAgent(a, agent)));
