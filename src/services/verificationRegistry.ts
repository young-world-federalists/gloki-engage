// The app-wide verification contract (GlokiVerification.sol): the single
// source of truth for who is verified. THE ONLY module that talks to it.
//
// Deployed by the first person to get verified (the founder and steward) on
// their own agent and node. Where it lives is published in the application
// settings contract (applicationSettings.ts). Everyone else uses it as a
// guest; every action is the signer's own.
//
// The list is not public. A verified person reads all of it. Anyone else
// reads what concerns them: their own requests and vouches, the verified
// people they asked (everyone, for the sequential phase's candidate), and
// whether agents they already know are verified. Those reads are signed, so
// a signed-in person joins the contract as a guest when their node does that
// without asking. A visitor, or a person whose node would ask, gets a count.
//
// Phases, by how many people are verified (V):
//   not started  founder     the one person the project team named deploys it and becomes steward
//   V 1..3       sequential  one candidate at a time, vouched by everyone verified; the first vouch
//                            makes a person the candidate, asking does not
//   V >= 4       open        four vouches from verified people
import { closeToVisitorsQuietly, currentAgent, deploy, holdsOrJoinsQuietly, myContracts, publicRead, read, write, type ApprovalPurpose, type ContractHost } from './ibc';
import { getFounder, getVerificationLocation, registerVerificationHost } from './applicationSettings';
import { VERIFICATION } from './contractSources';
import { readDigitalAgentProfile } from '../components/identity/agent/digitalAgentContract';

const VERIFICATION_CONTRACT_NAME = 'gloki-verification';
/** V at which the open phase starts (and the vouches it needs). Mirrors the contract. */
const OPEN_THRESHOLD = 4;
/** How many people one person can have asked at a time. Mirrors the contract. */
export const MAX_ASKS = 50;
const NOBODY = '0x0000000000000000000000000000000000000000';

export type VerificationPhase = 'founder' | 'sequential' | 'open';

/** Where a person's node and profile contract are, so others can show their name. */
export interface RegistryIdentity {
  publicKey: string;
  address: string;
  profile: string;
}

interface VerifiedRecord {
  key: string;
  at: string;
  method: 'founder' | 'sequential' | 'vouches';
  vouchers: string[];
  address: string;
  profile: string;
}

interface RegistryRequest {
  requester: string;
  approver: string;
  address: string;
  profile: string;
  at: string;
  status: 'pending' | 'approved' | 'declined';
}

interface RegistryVouch {
  voucher: string;
  requester: string;
  at: string;
}

export interface RegistryStatus {
  /** null = no verification contract yet (founder phase). */
  contractId: string | null;
  steward: string;
  /** The verified people the reader may see: all of them only when `whole`. */
  verified: VerifiedRecord[];
  /** How many people are verified, whoever reads. */
  verifiedCount: number;
  /** The reader is verified: `verified` is everyone, `requests` what waits on the reader (the newest 100) and the candidate's, `vouches` everyone's (the newest 100). Otherwise they are the reader's own. */
  whole: boolean;
  /** The sequential phase's one candidate, the person who holds a first vouch: '' when the slot is free; SOMEONE_ELSE when it is taken and the reader may not know by whom. */
  candidate: string;
  /** When the candidate got their first vouch, in ms; 0 when it is free, or when the reader may not know. */
  candidateSince: number;
  requests: RegistryRequest[];
  vouches: RegistryVouch[];
}

/** `candidate` for a reader who is not verified, when another person holds the slot. */
const SOMEONE_ELSE = 'someone else';

export interface PersonSummary {
  publicKey: string;
  name: string;
  country: string;
}

const EMPTY_STATUS: RegistryStatus = {
  contractId: null,
  steward: '',
  verified: [],
  verifiedCount: 0,
  whole: false,
  candidate: '',
  candidateSince: 0,
  requests: [],
  vouches: [],
};

export function phaseOf(status: RegistryStatus): VerificationPhase {
  if (!status.contractId) return 'founder';
  return status.verifiedCount < OPEN_THRESHOLD ? 'sequential' : 'open';
}

/** Vouches `publicKey` holds from people who are verified. */
export function vouchersFor(status: RegistryStatus, publicKey: string): string[] {
  const verified = new Set(status.verified.map((v) => v.key));
  return status.vouches.filter((v) => v.requester === publicKey && verified.has(v.voucher)).map((v) => v.voucher);
}

/** How many vouches `publicKey` needs right now: everyone verified (sequential) or four (open). */
export function requiredVouches(status: RegistryStatus): number {
  return phaseOf(status) === 'sequential' ? status.verifiedCount : OPEN_THRESHOLD;
}

/** Mirrors the contract's register() rules, so the app only offers it when it will pass. */
export function canRegister(status: RegistryStatus, publicKey: string): boolean {
  if (!status.contractId || status.verified.some((v) => v.key === publicKey)) return false;
  const vouchers = new Set(vouchersFor(status, publicKey));
  if (phaseOf(status) === 'sequential') {
    // The candidate reads every verified person, so the two counts agree once that read is in.
    return status.candidate === publicKey
      && status.verified.length === status.verifiedCount
      && status.verified.every((v) => vouchers.has(v.key));
  }
  return vouchers.size >= OPEN_THRESHOLD;
}

/**
 * Whether `requester` cannot be vouched for now, because someone else holds the
 * one place (fewer than four verified). As far as the reader can tell.
 */
export function mustWait(status: RegistryStatus | null, requester: string): boolean {
  return !!status?.candidate && phaseOf(status) === 'sequential' && status.candidate.toLowerCase() !== requester.toLowerCase();
}

/** How many people wait for `me`'s vouch that `me` can say yes to now: what the menu's dot and number stand for. */
export function answerableRequests(status: RegistryStatus | null, me: string): number {
  if (!status?.whole || !me) return 0;
  return status.requests.filter((r) => r.approver === me && r.status === 'pending' && !mustWait(status, r.requester)).length;
}

// ── Lookup ──────────────────────────────────────────────────────────────────

interface VerificationTarget {
  contractId: string;
  host: ContractHost;
}

let known: VerificationTarget | null = null;

/** The verification contract and the host whose copy is read, or null if verification hasn't started. */
async function findVerification(): Promise<VerificationTarget | null> {
  if (known) return known;
  const location = await getVerificationLocation();
  // The one host listed is the founder's node (ApplicationSettings.sol).
  known = location ? { contractId: location.contract, host: location.hosts[0] } : null;
  return known;
}

const iso = (seconds: unknown): string => new Date(Number(seconds ?? 0) * 1000).toISOString();

type Row = Record<string, unknown>;

let statusInFlight: { agent: string; read: Promise<RegistryStatus> } | null = null;

/** The contract's state, as the signed-in person may read it. Concurrent callers share one read. */
export function getRegistryStatus(): Promise<RegistryStatus> {
  const agent = currentAgent() ?? '';
  if (statusInFlight?.agent === agent) return statusInFlight.read;
  const mine = { agent, read: readStatus() };
  statusInFlight = mine;
  void mine.read.catch(() => {}).finally(() => {
    if (statusInFlight === mine) statusInFlight = null;
  });
  return mine.read;
}

// A node that would ask its person about the join is tried again later,
// twice as late each time.
const QUIET_JOIN_RETRY_MS = 60_000;
const QUIET_JOIN_RETRY_MAX_MS = 16 * 60_000;
let unsigned: { agent: string; until: number; wait: number } | null = null;
let joining: { agent: string; attempt: Promise<boolean> } | null = null;

type Reader = { agent: string; verified: boolean };
// What the last read learnt about the signed-in person. A verified person
// stays verified, so their next read goes straight to the whole list.
let reader: Reader | null = null;

const rows = (value: unknown): Row[] => (Array.isArray(value) ? (value as Row[]) : []);
const toVerified = (v: Row): VerifiedRecord => ({
  key: String(v.key),
  at: iso(v.at),
  method: v.method as VerifiedRecord['method'],
  vouchers: (v.vouchers as string[]) ?? [],
  address: String(v.node ?? ''),
  profile: String(v.profile ?? ''),
});
const toRequest = (r: Row): RegistryRequest => ({
  requester: String(r.requester),
  approver: String(r.approver),
  address: String(r.node ?? ''),
  profile: String(r.profile ?? ''),
  at: iso(r.at),
  status: r.status as RegistryRequest['status'],
});
const toVouch = (v: Row): RegistryVouch => ({ voucher: String(v.voucher), requester: String(v.requester), at: iso(v.at) });

/** Whether the signed-in person's reads of the contract are signed (they hold it, or their node joined it without asking). */
async function signsReads(target: VerificationTarget): Promise<boolean> {
  const me = currentAgent();
  if (!me) return false;
  // A node that would ask its person is not tried again at every look.
  if (unsigned?.agent === me && Date.now() < unsigned.until) return false;
  // One try at a time, whoever asks (the status and the trust reads both do).
  if (joining?.agent !== me) {
    const mine = { agent: me, attempt: holdsOrJoinsQuietly(target.contractId, target.host, VERIFICATION) };
    joining = mine;
    void mine.attempt.catch(() => {}).finally(() => {
      if (joining === mine) joining = null;
    });
  }
  const signs = await joining.attempt;
  if (signs) {
    if (unsigned?.agent === me) unsigned = null;
  } else if (currentAgent() === me) {
    const wait = unsigned?.agent === me ? Math.min(unsigned.wait * 2, QUIET_JOIN_RETRY_MAX_MS) : QUIET_JOIN_RETRY_MS;
    unsigned = { agent: me, until: Date.now() + wait, wait };
  }
  return signs;
}

/** Forgets what was read for the person who was signed in: the next reads are another person's. */
export function forgetReader(): void {
  reader = null;
  unsigned = null;
  joining = null;
  statusInFlight = null;
  summaryCache.clear();
}

async function readStatus(): Promise<RegistryStatus> {
  const target = await findVerification();
  if (!target) return EMPTY_STATUS;
  try {
    return await readClosedStatus(target);
  } catch (err) {
    // A list from before it was closed (2026-12-13) has none of the newer reads, and answers its
    // whole status to anyone: read it that way rather than locking everyone out. A closed list
    // refuses this read to anyone it would not show the list to, so nothing more is shown.
    const open = await publicRead(target.host, target.contractId, 'get_status').catch(() => null);
    if (open) return statusFrom(target.contractId, open as Row);
    throw err;
  }
}

async function readClosedStatus(target: NonNullable<Awaited<ReturnType<typeof findVerification>>>): Promise<RegistryStatus> {
  const { contractId } = target;
  const me = currentAgent();

  if (!me || !(await signsReads(target))) {
    const [steward, count, taken] = (await publicRead(target.host, contractId, 'get_summary')) as [string, unknown, boolean];
    return { ...EMPTY_STATUS, contractId, steward: String(steward ?? ''), verifiedCount: Number(count ?? 0), candidate: taken ? SOMEONE_ELSE : '' };
  }

  if (reader?.agent !== me || !reader.verified) {
    const mine = (await read(contractId, 'get_mine')) as Row;
    reader = { agent: me, verified: mine.verified === true };
    if (!reader.verified) {
      return {
        contractId,
        steward: String(mine.steward ?? ''),
        verified: rows(mine.people).map(toVerified),
        verifiedCount: Number(mine.verifiedCount ?? 0),
        whole: false,
        candidate: mine.candidate === true ? me : mine.candidateTaken === true ? SOMEONE_ELSE : '',
        candidateSince: 0,
        requests: rows(mine.requests).map(toRequest),
        vouches: rows(mine.vouches).map(toVouch),
      };
    }
  }

  return statusFrom(contractId, (await read(contractId, 'get_status')) as Row);
}

/** The whole list, as `get_status` gives it. */
function statusFrom(contractId: string, s: Row): RegistryStatus {
  const verified = rows(s.verified).map(toVerified);
  const free = !s.candidate || s.candidate === NOBODY;
  return {
    contractId,
    steward: String(s.steward ?? ''),
    verified,
    verifiedCount: verified.length,
    whole: true,
    candidate: free ? '' : String(s.candidate),
    // The contract counts in seconds.
    candidateSince: free ? 0 : Number(s.candidateSince ?? 0) * 1000,
    requests: rows(s.requests).map(toRequest),
    vouches: rows(s.vouches).map(toVouch),
  };
}

const TRUST_BATCH = 50;

/**
 * For a reader who is not verified: whether each of these agents is verified.
 * Answers only for ids the reader passes, so the list itself stays closed.
 * Empty when the reader's reads are not signed.
 */
export async function trustOfAgents(agents: string[]): Promise<Map<string, boolean>> {
  const known = new Map<string, boolean>();
  const target = await findVerification();
  if (!target || agents.length === 0 || !(await signsReads(target))) return known;
  for (let i = 0; i < agents.length; i += TRUST_BATCH) {
    const some = agents.slice(i, i + TRUST_BATCH);
    const verified = (await read(target.contractId, 'get_trust', { who: some })) as boolean[];
    some.forEach((agent, k) => known.set(agent.toLowerCase(), verified[k] === true));
  }
  return known;
}

// ── Writes ──────────────────────────────────────────────────────────────────

async function act(method: string, values: Record<string, unknown>, purpose?: ApprovalPurpose): Promise<void> {
  const target = await findVerification();
  if (!target) throw new Error('Verification has not started');
  await write(target.contractId, method, values, { guest: { host: target.host, ...VERIFICATION }, purpose });
  unsigned = null;
}

/**
 * The list keeps the profile a person is written with, for good: without one,
 * their name could never show. The screens wait for it; this is the last guard.
 */
function needsProfile(me: RegistryIdentity): void {
  if (!me.profile) throw new Error('No profile to be listed with yet');
}

/**
 * Whether a list `me` deployed earlier may be the one that starts now: only one
 * that nobody else ever came to, left by a try that stopped before it was
 * recorded. A list with other people on it, or asking, was in use: the
 * application account's reset has put it away, and it must not come back. Nor
 * may one that lists `me` under another node or profile: a list keeps those for
 * good.
 */
async function isUnused(contractId: string, me: RegistryIdentity): Promise<boolean> {
  const [, count, taken] = (await read(contractId, 'get_summary')) as [string, unknown, boolean];
  if (Number(count) !== 1 || taken) return false;
  const { verified: [own], requests } = statusFrom(contractId, (await read(contractId, 'get_status')) as Row);
  return requests.length === 0 && own.address === me.address && own.profile === me.profile;
}

/**
 * Founder phase: deploys the verification contract on `me`'s own agent and
 * node, which makes `me` its steward and first
 * verified person, then publishes where it lives in the application
 * settings. Only the person the project team named there may: anyone else is
 * told so before anything is deployed ('No founder is named yet', or the
 * settings contract's own words). Throws 'Verification has already started' if
 * a list is recorded meanwhile.
 */
export async function becomeFounder(me: RegistryIdentity): Promise<void> {
  needsProfile(me);
  known = null;
  // The deploy is silent under the user's trust; without it, the node's page
  // asks (from this click, or the approval dialog's). The settings refuse a
  // second contract, so one that is recorded already is found out first. A
  // contract deployed by an earlier try, stopped before registering, is reused,
  // but only one of today's source (a list this person founded under earlier
  // settings has other reads and rules), only if visitors can read it (one that
  // was put away below stays closed to them), and only if nobody used it
  // (isUnused). One that cannot be read, such as a deploy the node refused, is
  // passed over: it must not stand in the way of a new list.
  const file = Object.keys(VERIFICATION.source)[0];
  const [founder, recorded, held] = await Promise.all([getFounder(), getVerificationLocation(), myContracts(true, VERIFICATION.contractName)]);
  if (!founder) throw new Error('No founder is named yet');
  if (founder.toLowerCase() !== me.publicKey.toLowerCase()) throw new Error('Only the named founder can start verification');
  const lists = held.filter((c) => c.name === VERIFICATION_CONTRACT_NAME && c.role === 'partner');
  // Recorded meanwhile, by this person's own earlier press: that one stays the list.
  let deployed = lists.find((c) => c.id === recorded?.contract);
  if (recorded && !deployed) throw new Error('Verification has already started');
  for (const c of deployed ? [] : lists) {
    if (!c.public || c.source?.[file] !== VERIFICATION.source[file] || !(await isUnused(c.id, me).catch(() => false))) continue;
    deployed = c;
    break;
  }
  // An earlier list cannot be changed or taken away, but this person's node can
  // stop showing it to visitors, where it does that without asking. One that is
  // not public is left alone: it may be another window's, live a moment ago and
  // about to be made public and recorded.
  for (const earlier of lists) if (earlier !== deployed && earlier.public) void closeToVisitorsQuietly(earlier.id);
  const contractId = deployed?.id ?? (await deploy({
    ...VERIFICATION,
    name: VERIFICATION_CONTRACT_NAME,
    args: { node: me.address, profile: me.profile },
  }));
  await registerVerificationHost(me.address, contractId);
  known = { contractId, host: { server: me.address, agent: me.publicKey } };
  reader = null;
}

export async function requestVouch(me: RegistryIdentity, approver: string): Promise<void> {
  needsProfile(me);
  return act('request_vouch', { approver, node: me.address, profile: me.profile });
}

/** Takes back a request that was not answered with a vouch, which makes room for another. */
export function withdrawRequest(approver: string): Promise<void> {
  return act('withdraw_request', { approver });
}

/** The signed-in person vouches for `requester`. While fewer than four are verified, refused if someone else holds the place. */
export function vouch(requester: string): Promise<void> {
  return act('vouch', { requester });
}

/** The signed-in person declines `requester`'s request. */
export function declineVouch(requester: string): Promise<void> {
  return act('decline_vouch', { requester });
}

/** Adds the signed-in person to the verified list with the vouches collected; the contract re-checks every one. */
export async function register(me: RegistryIdentity, vouchers: string[]): Promise<void> {
  needsProfile(me);
  return act('register', { vouchers, node: me.address, profile: me.profile }, 'finishVerification');
}

/** The steward frees the one place from `candidate`, the person their page showed. Refused, and nothing changes, if somebody else holds it by now, or nobody. */
export function freePlace(candidate: string): Promise<void> {
  return act('free_place', { expected: candidate });
}

// ── Names ───────────────────────────────────────────────────────────────────

const summaryCache = new Map<string, Promise<PersonSummary>>();

/** Name + country from the person's public profile contract. The name is empty when there is none to read: a piece of an id is not a name, and each screen says so in words. */
export function personSummary(person: { key: string; address: string; profile: string }): Promise<PersonSummary> {
  const cached = summaryCache.get(person.key);
  if (cached) return cached;
  const fallback: PersonSummary = { publicKey: person.key, name: '', country: '' };
  if (!person.address || !person.profile) return Promise.resolve(fallback);
  const promise = (async (): Promise<PersonSummary> => {
    const profile = await readDigitalAgentProfile({ serverUrl: person.address, publicKey: person.key, contractId: person.profile });
    if (!profile?.displayName) return fallback;
    return { publicKey: person.key, name: profile.displayName, country: profile.country };
  })().catch(() => fallback);
  summaryCache.set(person.key, promise);
  // Only a resolved name is kept; a failed lookup is retried on the next read.
  void promise.then((summary) => {
    if (summary === fallback) summaryCache.delete(person.key);
  });
  return promise;
}
