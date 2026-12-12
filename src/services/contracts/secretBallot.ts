// An issue's secret vote: SecretBallot.sol, deployed by the issue's organizer
// on their own node and made public. The issue points to it with one property
// (`secret_ballot`), so nothing about the issue contract changes.
//
// What happens where:
//   - The roll and the polls are read from the organizer's public copy.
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
import type { BallotReceipt, BeaconChain, Poll, PollRecord, SealRules } from '../ballot/index.ts';

const lib = () => import('../ballot/index.ts');

// ─── The ballot boxes this build of the app trusts ──────────────────────────

/** The boxes' drand chain and the boxes' addresses: VITE_BALLOT_NETWORK, as JSON. */
export interface BallotNetwork {
  chain: BeaconChain;
  /** Where a round's signature can be fetched (drand's HTTP form). The boxes, unless the setting names others. */
  sources: string[];
  /** The boxes that hand ballots in. */
  boxes: string[];
}

const NETWORK_SETTING: string = import.meta.env.VITE_BALLOT_NETWORK ?? '';

/** Whether this build knows any ballot boxes. Without them the app offers no secret vote. */
export const secretVoteAvailable = (): boolean => NETWORK_SETTING.trim() !== '';

let network: Promise<BallotNetwork> | null = null;

const urlList = (v: unknown): string[] | null =>
  Array.isArray(v) && v.length > 0 && v.every((u) => typeof u === 'string' && /^https?:\/\/[^\s]+$/.test(u)) ? (v as string[]) : null;

/** The setting, checked: the chain's hash is worked out here, never taken from the setting. */
export function ballotNetwork(): Promise<BallotNetwork> {
  network ??= (async () => {
    if (!secretVoteAvailable()) throw new Error('This app was built without ballot boxes');
    const { beaconChainOf } = await lib();
    const raw = JSON.parse(NETWORK_SETTING) as { chain?: Record<string, unknown>; sources?: unknown; boxes?: unknown };
    const boxes = urlList(raw.boxes);
    if (!raw.chain || !boxes) throw new Error('VITE_BALLOT_NETWORK needs a chain and at least one box');
    const c = raw.chain;
    const chain = beaconChainOf({
      public_key: String(c.public_key ?? ''),
      period: Number(c.period),
      genesis_time: Number(c.genesis_time),
      group_hash: String(c.group_hash ?? c.groupHash ?? ''),
      beacon_id: String(c.beacon_id ?? ''),
    });
    return { chain, boxes, sources: urlList(raw.sources) ?? boxes };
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

/** Where an issue's ballot lives: the contract, and the organizer's node and agent. */
export interface BallotLink {
  contract: string;
  server: string;
  agent: string;
}

export function parseBallotLink(value: unknown): BallotLink | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const v = JSON.parse(value) as Partial<BallotLink>;
    const ok =
      typeof v.contract === 'string' && /^0x[0-9a-f]{64}$/.test(v.contract) &&
      typeof v.server === 'string' && /^https?:\/\/[^\s]+$/.test(v.server) &&
      typeof v.agent === 'string' && /^0x[0-9a-fA-F]{40}$/.test(v.agent);
    return ok ? { contract: v.contract!, server: v.server!, agent: v.agent! } : null;
  } catch {
    return null;
  }
}

const hostOf = (link: BallotLink): ContractHost => ({ server: link.server, agent: link.agent });
const sameAgent = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

// ─── Reading a ballot ───────────────────────────────────────────────────────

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
  /** Agents on the roll, in the order they enrolled. */
  members: string[];
  /** Each one's identity commitment, in the same order. */
  commitments: bigint[];
  polls: SecretPoll[];
}

const SHARE_MS = 3000;
const recent = new Map<string, { at: number; value: Promise<SecretBallotState> }>();

/** Forgets what was read of a ballot, after this device changed it. */
function forget(link: BallotLink): void {
  recent.delete(link.contract);
}

/** The roll and the polls, from the organizer's public copy. Several screens ask at once; they share one reading. */
export function readSecretBallot(link: BallotLink, fresh = false): Promise<SecretBallotState> {
  const cached = recent.get(link.contract);
  if (!fresh && cached && Date.now() - cached.at < SHARE_MS) return cached.value;
  const value = (async (): Promise<SecretBallotState> => {
    const { pollOf, opensAt, assertSafeToSeal } = await lib();
    const host = hostOf(link);
    const [subject, roll, count] = await Promise.all([
      publicRead(host, link.contract, 'subject') as Promise<string>,
      publicRead(host, link.contract, 'get_roll_members') as Promise<[string[], string[]]>,
      publicRead(host, link.contract, 'poll_count') as Promise<string>,
    ]);
    const rules = await sealRules();
    const polls: SecretPoll[] = [];
    for (let id = 1; id <= Number(count); id++) {
      const record = (await publicRead(host, link.contract, 'get_poll', { poll_id: id })) as PollRecord;
      let poll: Poll;
      try {
        poll = pollOf(id, record);
      } catch {
        continue; // a poll this app cannot read is not offered
      }
      let safe = true;
      try {
        assertSafeToSeal(poll.timelock, poll.closes_at, poll.opening_ends_at, rules);
      } catch {
        safe = false;
      }
      polls.push({
        id,
        kind: poll.kind,
        question: record.question,
        labels: poll.labels,
        credits: poll.credits,
        minRoll: poll.min_roll,
        closesAt: poll.closes_at,
        opensAt: opensAt(poll),
        openingEndsAt: poll.opening_ends_at,
        cast: Number(record.cast),
        counted: Number(record.counted),
        spoiled: Number(record.spoiled),
        totals: record.totals.map(Number),
        safe,
        poll,
      });
    }
    return { link, subject, members: roll[0], commitments: roll[1].map(BigInt), polls };
  })();
  recent.set(link.contract, { at: Date.now(), value });
  value.catch(() => recent.delete(link.contract));
  return value;
}

/** The poll a screen shows for a kind: the latest one. */
export const latestPoll = (state: SecretBallotState, kind: SecretPoll['kind']): SecretPoll | null =>
  [...state.polls].reverse().find((p) => p.kind === kind) ?? null;

/** Whether a poll's totals may be shown: its round is out and the count has started (or there was nothing to count). */
export const resultsAreOut = (poll: SecretPoll, now = Date.now() / 1000): boolean =>
  now >= poll.opensAt && (poll.counted + poll.spoiled > 0 || poll.cast === 0);

// ─── This device's ballot paper ─────────────────────────────────────────────
// One secret per person and browser, kept in localStorage. Every roll's
// identity is derived from it, so one secret covers every vote. It never
// leaves the device unless its owner copies it out (exportBallotKey).

const keyName = (agent: string) => `gloki.ballot.key.${agent.toLowerCase()}`;
const receiptsName = (agent: string) => `gloki.ballot.receipts.${agent.toLowerCase()}`;
const hex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (text: string): Uint8Array => Uint8Array.from(text.match(/../g) ?? [], (h) => parseInt(h, 16));

function storedSecret(agent: string): Uint8Array | null {
  const text = localStorage.getItem(keyName(agent));
  return text && /^[0-9a-f]{64}$/.test(text) ? unhex(text) : null;
}

async function deviceSecret(agent: string): Promise<Uint8Array> {
  const stored = storedSecret(agent);
  if (stored) return stored;
  const { newVoterSecret } = await lib();
  const secret = newVoterSecret();
  localStorage.setItem(keyName(agent), hex(secret));
  return secret;
}

const KEY_PREFIX = 'gloki-ballot-key-1.';

/** This device's ballot key as text, to carry to another device. Whoever holds it can vote as its owner. */
export async function exportBallotKey(agent: string): Promise<string> {
  return KEY_PREFIX + hex(await deviceSecret(agent));
}

/** Takes a ballot key from another device. Returns false for text that is not one. */
export function importBallotKey(agent: string, text: string): boolean {
  const body = text.replace(/\s+/g, '');
  if (!body.startsWith(KEY_PREFIX) || !/^[0-9a-f]{64}$/.test(body.slice(KEY_PREFIX.length))) return false;
  localStorage.setItem(keyName(agent), body.slice(KEY_PREFIX.length));
  return true;
}

/**
 * Where a member stands on a roll:
 * - `here`: on the roll, with this device's ballot paper;
 * - `elsewhere`: on the roll, with a ballot paper this device does not hold;
 * - `admitted`: may enrol;
 * - `not-admitted`: the organizer has not put them on the voter list.
 */
export type Enrolment = 'here' | 'elsewhere' | 'admitted' | 'not-admitted';

export async function enrolmentOf(state: SecretBallotState, agent: string): Promise<Enrolment> {
  const index = state.members.findIndex((m) => sameAgent(m, agent));
  if (index >= 0) {
    const secret = storedSecret(agent);
    if (!secret) return 'elsewhere';
    const { voterIdentityFor, commitmentOf } = await lib();
    return commitmentOf(voterIdentityFor(secret, state.link.contract)) === state.commitments[index] ? 'here' : 'elsewhere';
  }
  const admitted = (await publicRead(hostOf(state.link), state.link.contract, 'is_admitted', { agent })) as boolean;
  return admitted ? 'admitted' : 'not-admitted';
}

/** Puts this device's ballot paper on the roll, in the member's own name (their node asks for their passkey). */
export async function enrol(link: BallotLink): Promise<void> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { voterIdentityFor, commitmentOf } = await lib();
  const identity = voterIdentityFor(await deviceSecret(agent), link.contract);
  await write(link.contract, 'enroll', { commitment: commitmentOf(identity).toString() }, { guest: { host: hostOf(link), ...SECRET_BALLOT } });
  forget(link);
}

// ─── Receipts ───────────────────────────────────────────────────────────────
// What the device keeps of a ballot it made: enough to find it on the ledger,
// to show its owner what they chose, and to hand it in again by another route.

interface StoredReceipt {
  nullifier: string;
  choices: string[];
  salt: string;
  /** The ballot code, for handing in by hand (the boxes' paste-in pages). */
  code: string;
  /** Whether a box said it recorded the ballot. */
  sent: boolean;
}

function receipts(agent: string): Record<string, StoredReceipt> {
  try {
    return (JSON.parse(localStorage.getItem(receiptsName(agent)) ?? '{}') ?? {}) as Record<string, StoredReceipt>;
  } catch {
    return {};
  }
}

const receiptKey = (link: BallotLink, pollId: number) => `${link.contract}/${pollId}`;

function saveReceipt(agent: string, link: BallotLink, pollId: number, receipt: StoredReceipt): void {
  localStorage.setItem(receiptsName(agent), JSON.stringify({ ...receipts(agent), [receiptKey(link, pollId)]: receipt }));
}

export interface MyBallot {
  choices: number[];
  /** The ballot code, to paste into a box's page if no box could be reached. */
  code: string;
  /** Whether a box said it recorded the ballot. */
  sent: boolean;
}

/** The ballot this device made for a poll, or null. */
export function myBallot(link: BallotLink, pollId: number, agent: string): MyBallot | null {
  const r = receipts(agent)[receiptKey(link, pollId)];
  return r ? { choices: r.choices.map(Number), code: r.code, sent: r.sent } : null;
}

/** Whether this device's ballot for a poll is on the ledger, unchanged. */
export async function ballotIsRecorded(link: BallotLink, poll: SecretPoll, agent: string): Promise<boolean> {
  const r = receipts(agent)[receiptKey(link, poll.id)];
  if (!r) return false;
  const { openingCommitment, toHex } = await lib();
  const [number, commitment] = (await publicRead(hostOf(link), link.contract, 'ballot_of', { poll_id: poll.id, nullifier: r.nullifier })) as [string, string];
  const mine = toHex(openingCommitment(poll.poll.scope, r.choices.map(BigInt), unhex(r.salt)));
  const recorded = number !== '0' && commitment === mine;
  if (recorded && !r.sent) saveReceipt(agent, link, poll.id, { ...r, sent: true });
  return recorded;
}

// ─── Voting ─────────────────────────────────────────────────────────────────

/** Asks each box to serve a ballot. A box that already does, or whose steward allowed the organizer, answers ok. */
async function askBoxesToServe(link: BallotLink, boxes: readonly string[]): Promise<boolean[]> {
  return Promise.all(
    boxes.map(async (url) => {
      try {
        const res = await fetch(new URL('serve', url.endsWith('/') ? url : `${url}/`), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(link),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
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
 * Makes this member's ballot for a poll and hands it to the ballot boxes.
 * `choices` holds one number per label. Resolves with whether a box recorded
 * it; when none did, the ballot is kept and can be handed in by hand
 * (myBallot gives its code). Making the ballot takes a few seconds on a phone.
 * With `send` false the ballot is only made and kept: for a member who hands
 * it in themselves, for instance through Tor, so that no box sees their address.
 */
export async function castSecretVote(
  link: BallotLink,
  poll: SecretPoll,
  choices: readonly number[],
  onStep?: (step: VoteStep) => void,
  send = true,
): Promise<boolean> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const kept = receipts(agent)[receiptKey(link, poll.id)];
  const { makeBallot, encodeBallotCode, rollOf, voterIdentityFor, submitBallotCode } = await lib();
  const { boxes } = await ballotNetwork();
  let code = kept?.code;
  if (!kept) {
    onStep?.('preparing');
    const secret = storedSecret(agent);
    if (!secret) throw new Error('This device holds no ballot paper');
    // The roll as it is now: a ballot proves membership in the latest one this device saw.
    const state = await readSecretBallot(link, true);
    const { ballot, receipt } = await makeBallot({
      identity: voterIdentityFor(secret, link.contract),
      roll: rollOf(state.commitments),
      poll: poll.poll,
      choices: choices.map(BigInt),
      artifacts: artifacts(),
      rules: await sealRules(),
    });
    code = encodeBallotCode(link.contract, ballot);
    // Kept before it is sent: one person has one ballot per poll, so a second try must send this same one.
    saveReceipt(agent, link, poll.id, storedReceipt(receipt, code, false));
  }
  if (!send) return false;
  onStep?.('sending');
  await askBoxesToServe(link, boxes);
  const answers = await submitBallotCode(boxes, code!);
  const sent = answers.some((a) => a.ok);
  if (sent) saveReceipt(agent, link, poll.id, { ...receipts(agent)[receiptKey(link, poll.id)], sent: true });
  forget(link);
  return sent;
}

const storedReceipt = (receipt: BallotReceipt, code: string, sent: boolean): StoredReceipt => ({
  nullifier: receipt.nullifier.toString(),
  choices: receipt.choices.map(String),
  salt: hex(receipt.salt),
  code,
  sent,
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

/** How long after a poll's round its ballots can still be opened. */
const OPENING_SECONDS = 48 * 3600;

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
  /** Seconds. */
  closesAt: number;
  minRoll: number;
  onStep?: (step: SetupStep) => void;
}

/**
 * Sets up an issue's secret vote on the organizer's own node: the ballot
 * contract, its voter list and one quadratic poll that closes at `closesAt`.
 * Resolves with the link to store on the issue (the caller does that, last,
 * so a setup that failed half-way is never linked).
 */
export async function setUpSecretVote(setup: SecretVoteSetup, serverUrl: string): Promise<BallotLink> {
  const agent = currentAgent();
  if (!agent) throw new Error('Not signed in to a node');
  const { firstRoundFrom, roundTime, SEAL_MARGIN_SECONDS } = await lib();
  const { chain, sources, boxes } = await ballotNetwork();
  if (setup.labels.length === 0) throw new Error('There is nothing to vote on yet');

  setup.onStep?.('creating');
  const contract = await deploy({ ...SECRET_BALLOT, name: setup.title, args: { title_: setup.title, subject_: setup.initiativeId, open_to_all: false } });
  const link: BallotLink = { contract, server: serverUrl, agent };

  setup.onStep?.('admitting');
  await write(contract, 'admit', { agents: [...setup.voters] });

  setup.onStep?.('opening');
  const round = firstRoundFrom(chain, setup.closesAt + SEAL_MARGIN_SECONDS);
  await write(contract, 'open_poll', {
    question: setup.title,
    kind: 'quadratic',
    labels: [...setup.labels],
    credits: setup.credits,
    min_roll: setup.minRoll,
    closes_at: setup.closesAt,
    opening_ends_at: roundTime(chain, round) + OPENING_SECONDS,
    timelock: JSON.stringify({ chain, round, sources, boxes }),
    salt: `0x${hex(crypto.getRandomValues(new Uint8Array(32)))}`,
  });

  setup.onStep?.('boxes');
  const serving = await askBoxesToServe(link, boxes);
  if (!serving.some(Boolean)) throw new Error('No ballot box agreed to carry this vote. Ask a box steward to allow you as an organizer, then try again.');
  return link;
}

/** Adds members to a ballot's voter list (people who joined the community after the vote was set up). */
export async function admitVoters(link: BallotLink, agents: readonly string[]): Promise<void> {
  await write(link.contract, 'admit', { agents: [...agents] });
  forget(link);
}

/** The members of `agents` the ballot's voter list does not hold yet. */
export async function notYetAdmitted(link: BallotLink, agents: readonly string[]): Promise<string[]> {
  if (agents.length === 0) return [];
  const admitted = (await publicRead(hostOf(link), link.contract, 'are_admitted', { agents: [...agents] })) as boolean[];
  return agents.filter((_, i) => !admitted[i]);
}
