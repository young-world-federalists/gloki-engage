// The round on the real network (W1): an ordinary issue in a members-only
// community, read and written through its adapter (docs/PILOT.md, decision 2).
// Settings are the issue property `pilot_round`; drafts are proposals; a
// co-signature is an approval; talk is comments; a credit is a comment with
// category `pilot-credit`. Implements `RoundApi` (types.ts).
//
// Every failure is an Error whose message starts with a short stable code
// (`pilot/writing-closed: …`), for the screens to put in their own words.
//
// A round's address comes from a link, and a link can pair any issue, node and
// community. So before a round is read or written, the person's own copy of
// the community has to list that very issue on that node under that agent.
//
// The calls go to the issue's adapter directly, not through contractRead:
// that one follows the page's data mode at the moment of each call, and a
// person can move to a demo page while one of these is still under way.
import { store } from '../../../store';
import { currentAgent, join, myContracts, read, type ContractHost } from '../../ibc';
import { errorCode as thrownCode } from '../../errorText';
import { COMMUNITY, DIGITAL_AGENT } from '../../contractSources';
import { hostedContract, type HostedContract } from '../../contractHosts';
import {
  NO_BALLOT_PAPERS, answersVisitors, communityAccess, getBallotPapers, getCommunityDetails, getCommunityMembers,
  getInitiativeRefs, isGlokiEngageCommunityContract, joinCommunity, letIn as letIntoCommunity, makeInvitation,
} from '../../contracts/glokiEngageCommunity';
import { createInitiativeOnChain, registerInitiativeHost } from '../../contracts/glokiEngageInitiative';
import {
  ensureBallotPaper, paperPlace as placeOfPaper, readPapers, secretVoteAvailable, takeBallotPaper,
} from '../../contracts/secretBallot';
import { secretVoteOpenIn } from '../../openSecretVotes';
import { voteClockReady, voteNow } from '../../pathway/voteClock';
import { findDigitalAgentContract, readDigitalAgentProfile } from '../../../components/identity/agent/digitalAgentContract';
import { agentInRequest } from '../../../utils/joinRequest';
import { withoutPledges } from '../../pathway/pledges';
import type { IContract, IPartner } from '../../interfaces';
import { absoluteLink, roundPath } from '../paths';
import {
  currentDrafts, draftProblem, joinDraftText, linkRevisions, mayAddDraft, parseSettings, replacesIn, replacesMark,
  creditProblem, sameAgent, splitDraftText, type UnlinkedDraft,
} from '../rules';
import type {
  BallotLink, Credit, CreditChoice, Draft, DraftText, Member, Membership, NewComment, NewRound, PaperPlace, RecordRef, Round,
  RoundComment, RoundPhase, RoundRef, RoundSettings, RoundSummary, Signer,
} from '../types';

// ─── The issue properties and comment categories a round uses ───────────────

const ROUND_PROPERTY = 'pilot_round';
const BALLOT_PROPERTY = 'pilot_ballot';
export const RECORD_PROPERTY = 'pilot_record';
const CREDIT_CATEGORY = 'pilot-credit';
const CREDIT_CHOICES: readonly CreditChoice[] = ['full', 'first', 'country', 'none'];

// ─── Errors ─────────────────────────────────────────────────────────────────

export function pilotError(code: string, words: string, cause?: unknown): Error {
  return new Error(`pilot/${code}: ${words}`, cause === undefined ? undefined : { cause });
}

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The codes `services/ibc.ts` puts on what it throws that say more than any message, as the pilot's own. */
const BY_CODE = new Map<string | undefined, string>([
  ['no-answer', 'no answer came, so nobody knows whether it went through'],
  ['other-account', 'it was approved with another account'],
  ['unreachable', 'the server could not be reached'],
  ['clock', 'the date or time of this device is wrong, so the server turned it away'],
]);

/** What the node, the contracts and the approval page say, as codes. The first match counts. */
const KNOWN: [RegExp, string, string][] = [
  // Closed, or answered with "Not now" on the node's page.
  [/approval window was closed|the user denied|did not approve/i, 'approval-closed', 'the approval on your node was closed'],
  [/blocked the approval window/i, 'approval-blocked', 'your browser blocked the approval window of your node'],
  [/not signed in/i, 'signed-out', 'you are not signed in'],
  [/no such contract|members only|only members|enter this issue/i, 'not-a-member', 'only members of the community can do this'],
  [/solutions are closed/i, 'writing-closed', 'writing has closed'],
  [/unknown proposal/i, 'no-such-draft', 'there is no such draft'],
  [/unknown comment/i, 'no-such-comment', 'there is no such comment'],
  [/as many ballot papers|replaced your ballot paper as often/i, 'no-more-papers', 'no more new ballot papers can be taken here'],
  [/only the author or a co-author/i, 'not-organizer', 'only the organizer can do this'],
];

/** Runs `work`; whatever it throws leaves with a code, the original as its cause. */
export async function coded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (err) {
    const message = messageOf(err);
    if (message.startsWith('pilot/')) throw err;
    const code = thrownCode(err);
    const words = BY_CODE.get(code);
    if (code && words) throw pilotError(code, words, err);
    const known = KNOWN.find(([pattern]) => pattern.test(message));
    throw known ? pilotError(known[1], known[2], err) : pilotError('failed', message, err);
  }
}

const pause = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

export function signedIn(): string {
  const me = currentAgent();
  if (!me) throw pilotError('signed-out', 'you are not signed in');
  return me;
}

/** The signed-in person's node, as their communities and issues record it. */
export function myNode(): string {
  const { serverUrl } = store.getState().user;
  if (!serverUrl) throw pilotError('signed-out', 'you are not signed in');
  return serverUrl;
}

// ─── Reaching a round's issue ───────────────────────────────────────────────

const sameNode = (a: string, b: string): boolean => {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
};

// An issue a community once listed stays listed.
const listed = new Set<string>();
const listedKey = (ref: RoundRef): string => JSON.stringify([ref.community, ref.round, ref.server, ref.agent]).toLowerCase();

/** The round's issue, once the person's own copy of the community lists it exactly as the address says. */
export async function roundIssue(ref: RoundRef): Promise<HostedContract> {
  signedIn();
  const key = listedKey(ref);
  if (!listed.has(key)) {
    const found = (await getInitiativeRefs(ref.community)).some(
      (r) => r.contract.toLowerCase() === ref.round.toLowerCase() && sameAgent(r.agent, ref.agent) && sameNode(r.address, ref.server),
    );
    if (!found) throw pilotError('not-a-round', 'the community does not list this round');
    listed.add(key);
  }
  registerInitiativeHost(ref.round, ref.server, ref.agent, ref.community);
  const issue = hostedContract(ref.round);
  if (!issue) throw pilotError('not-a-round', 'this address is not a round on the network');
  return issue;
}

interface IssueState {
  title: string;
  brief: string;
  author: string;
  coAuthors: string[];
  properties: Record<string, string>;
}

/** What the issue says of itself. The three reads start together, and the adapter answers them from one. */
async function readIssue(issue: HostedContract): Promise<IssueState> {
  const [details, properties, roles] = (await Promise.all([
    issue.read({ name: 'get_details' }), issue.read({ name: 'get_properties' }), issue.read({ name: 'get_roles' }),
  ])) as [Record<string, unknown>, Record<string, string>, Record<string, unknown>];
  // What is read here decides whether writing or voting is over (`phaseFrom`, `openForWriting`).
  await voteClockReady();
  return {
    title: String(details.description ?? ''),
    brief: String(details.explanation ?? ''),
    author: String(details.author ?? ''),
    coAuthors: Array.isArray(roles.coAuthors) ? (roles.coAuthors as string[]) : [],
    properties,
  };
}

function settingsOf(state: IssueState): RoundSettings {
  const settings = parseSettings(state.properties[ROUND_PROPERTY]);
  if (!settings) throw pilotError('not-a-round', 'this issue is not a pilot round this app understands');
  return settings;
}

function parsed(value: string | undefined): Record<string, unknown> | null {
  if (!value) return null;
  try {
    const found: unknown = JSON.parse(value);
    return found && typeof found === 'object' ? (found as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const isNode = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\/[^\s]+$/.test(v);
const isAgent = (v: unknown): v is string => typeof v === 'string' && /^0x[0-9a-fA-F]{40}$/.test(v);
const isContract = (v: unknown): v is string => typeof v === 'string' && /^0x[0-9a-fA-F]{64}$/.test(v);
const isPoll = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;

/** A ballot link as stored, or null when it is not one. */
export function ballotLinkOf(v: Record<string, unknown> | null): BallotLink | null {
  if (!v || v.v !== 1 || !isContract(v.contract) || !isNode(v.server) || !isAgent(v.agent)) return null;
  if (!isPoll(v.deciding) || !isPoll(v.comparison) || v.deciding === v.comparison) return null;
  return { v: 1, contract: v.contract, server: v.server, agent: v.agent, deciding: v.deciding, comparison: v.comparison };
}

function recordRefOf(v: Record<string, unknown> | null): RecordRef | null {
  if (!v || !isContract(v.record) || !isNode(v.server) || !isAgent(v.agent)) return null;
  return { server: v.server, agent: v.agent, record: v.record };
}

/**
 * The phase, from the issue alone. A ballot property this app cannot read
 * still ends the writing: the round has a ballot, whatever it is.
 */
function phaseFrom(state: IssueState, settings: RoundSettings): RoundPhase {
  if (recordRefOf(parsed(state.properties[RECORD_PROPERTY]))) return 'result';
  if (!state.properties[BALLOT_PROPERTY]) return 'writing';
  return voteNow() < Date.parse(settings.voteCloses) ? 'voting' : 'counting';
}

/** The round's rules, while writing is open: drafts, revisions, co-signatures given and taken back, and comments. */
async function openForWriting(issue: HostedContract): Promise<RoundSettings> {
  const state = await readIssue(issue);
  const settings = settingsOf(state);
  if (phaseFrom(state, settings) !== 'writing' || voteNow() >= Date.parse(settings.joinBy)) {
    throw pilotError('writing-closed', 'writing has closed');
  }
  return settings;
}

function onlyOrganizer(state: IssueState, me: string): void {
  if (![state.author, ...state.coAuthors].some((a) => sameAgent(a, me))) throw pilotError('not-organizer', 'only the organizer can do this');
}

// ─── People ─────────────────────────────────────────────────────────────────

/** A member as their profile shows them; `known` is false when the profile could not be read just now. */
export interface Person extends Signer {
  known: boolean;
}

// Profiles live on their owners' nodes, which limit unsigned reads: one read
// each, kept a while. One that failed is asked again sooner.
const PROFILE_MS = 5 * 60_000;
const FAILED_PROFILE_MS = 20_000;
/** A page does not wait longer than this for one person's node. */
const PROFILE_WAIT_MS = 5000;
const profiles = new Map<string, { until: number; person: Promise<Person> }>();

function personFrom(member: IPartner): Promise<Person> {
  const key = `${member.agent} ${member.address} ${member.profile}`.toLowerCase();
  const blank = (known: boolean): Person => ({ agent: member.agent, name: '', country: '', known });
  if (!member.address || !member.profile) return Promise.resolve(blank(true));
  // One's own profile is on one's own node, and may just have been changed.
  const mine = sameAgent(member.agent, currentAgent());
  const kept = profiles.get(key);
  if (!mine && kept && Date.now() < kept.until) return kept.person;
  const person = readDigitalAgentProfile({ serverUrl: member.address, publicKey: member.agent, contractId: member.profile }).then(
    (p): Person => {
      const country = (p?.country ?? '').toUpperCase();
      return { ...blank(true), name: p?.displayName.trim() ?? '', country: /^[A-Z]{2}$/.test(country) ? country : '' };
    },
    (err): Person => {
      console.warn('[Pilot] a profile could not be read:', err);
      profiles.set(key, { until: Date.now() + FAILED_PROFILE_MS, person });
      return blank(false);
    },
  );
  profiles.set(key, { until: Date.now() + PROFILE_MS, person });
  return person;
}

/** The community's members with their names and countries: all of them, or those in `only`. */
export async function peopleOf(community: string, only?: readonly string[]): Promise<Person[]> {
  const members = await getCommunityMembers(community);
  const wanted = only ? members.filter((m) => only.some((a) => sameAgent(a, m.agent))) : members;
  return Promise.all(wanted.map((m) => Promise.race([
    personFrom(m),
    pause(PROFILE_WAIT_MS).then((): Person => ({ agent: m.agent, name: '', country: '', known: false })),
  ])));
}

/** Looks people up by agent id; someone who is not a member, or has no name yet, has an empty name. */
async function directory(community: string, agents: readonly string[]): Promise<(agent: string) => Signer> {
  const people = await peopleOf(community, agents);
  return (agent) => {
    const found = people.find((p) => sameAgent(p.agent, agent));
    return { agent, name: found?.name ?? '', country: found?.country ?? '' };
  };
}

// ─── Rounds ─────────────────────────────────────────────────────────────────

export function readRound(ref: RoundRef): Promise<Round> {
  return coded(async () => {
    const issue = await roundIssue(ref);
    const [state, community] = await Promise.all([readIssue(issue), getCommunityDetails({ contractId: ref.community })]);
    const settings = settingsOf(state);
    const nameOf = await directory(ref.community, [state.author]);
    return {
      ref,
      title: state.title,
      brief: state.brief,
      organizer: state.author,
      organizerName: nameOf(state.author).name,
      communityName: community?.name ?? '',
      settings,
      phase: phaseFrom(state, settings),
      ballot: ballotLinkOf(parsed(state.properties[BALLOT_PROPERTY])),
      record: recordRefOf(parsed(state.properties[RECORD_PROPERTY])),
    };
  });
}

/** What a look for rounds found, and why it may have missed some: the reads nobody answered. */
interface Look {
  rounds: RoundSummary[];
  unread: unknown[];
}

const wrongClock = (err: unknown): boolean => thrownCode(err) === 'clock';
const isGone = (err: unknown): boolean => /no such contract/i.test(messageOf(err));

/** One read per issue the community lists; an issue whose node does not answer is left out and noted. */
async function roundsOf(community: string): Promise<Look> {
  const [refs, details] = await Promise.all([getInitiativeRefs(community), getCommunityDetails({ contractId: community })]);
  const unread: unknown[] = [];
  const found = await Promise.all(refs.map(async (r): Promise<RoundSummary | null> => {
    const ref: RoundRef = { server: r.address, agent: r.agent, community, round: r.contract };
    listed.add(listedKey(ref));
    try {
      const state = await readIssue(await roundIssue(ref));
      const settings = parseSettings(state.properties[ROUND_PROPERTY]);
      if (!settings) return null;
      return { ref, title: state.title, communityName: details?.name ?? '', phase: phaseFrom(state, settings) };
    } catch (err) {
      console.warn('[Pilot] an issue could not be read:', err);
      if (!isGone(err)) unread.push(err);
      return null;
    }
  }));
  return { rounds: found.filter((r): r is RoundSummary => r !== null), unread };
}

/** The rounds that were found. None found while something did not answer is not "no round": it fails, so the person can try again. */
function roundsIn(looks: Look[]): RoundSummary[] {
  const rounds = looks.flatMap((l) => l.rounds);
  const unread = looks.flatMap((l) => l.unread);
  // Turned away for this device's clock: the server did answer, and `coded` says what is wrong.
  const clock = unread.find(wrongClock);
  if (rounds.length === 0 && clock) throw clock;
  if (rounds.length === 0 && unread.length > 0) throw pilotError('unreachable', 'the rounds could not be read', unread[0]);
  return rounds;
}

export function listRounds(community: string): Promise<RoundSummary[]> {
  return coded(async () => {
    signedIn();
    if (community) return roundsIn([await roundsOf(community)]);
    const mine = (await myContracts()).filter((c) => isGlokiEngageCommunityContract({ contract: c.contract ?? '' }));
    return roundsIn(await Promise.all(mine.map((c) => roundsOf(c.id).catch((err): Look => {
      console.warn('[Pilot] a community could not be read:', err);
      // One that answers "members only" has let the person go: it holds no round of theirs.
      return { rounds: [], unread: isGone(err) || /members only/i.test(messageOf(err)) ? [] : [err] };
    }))));
  });
}

const RULES = ['decides', 'credits', 'minCosigners', 'maxDraftsPerPerson', 'textLimit'] as const;
const httpsOrNone = (link: string | undefined): boolean => !link || /^https:\/\/[^\s]+$/.test(link);

/** The settings as stored; refused when reading them back would give other rules than the organizer set. */
function storedSettings(settings: RoundSettings): string {
  const read = parseSettings(settings);
  const kept = !!read && RULES.every((rule) => read[rule] === settings[rule]) && read.moments.length === settings.moments.length;
  if (!read || !kept) throw pilotError('bad-settings', 'a rule or a date of the round is not usable');
  if (Date.parse(read.joinBy) >= Date.parse(read.voteCloses)) throw pilotError('bad-settings', 'voting has to close after writing does');
  if (!read.moments.every((m) => httpsOrNone(m.link)) || !httpsOrNone(read.research.handover)) {
    throw pilotError('bad-settings', 'links have to start with https://');
  }
  return JSON.stringify(read);
}

/** Whether a new round's rules are on its issue after all: looked for a few times, as a write can land a little later. */
async function rulesStand(ref: RoundRef): Promise<boolean> {
  for (let i = 0; i < 4; i++) {
    if (i > 0) await pause(1000 * i);
    const state = await roundIssue(ref).then(readIssue).catch(() => null);
    if (state && parseSettings(state.properties[ROUND_PROPERTY])) return true;
  }
  return false;
}

/**
 * Creates the issue and makes it a round. When the issue was created and its
 * rules could not be written, the error (`pilot/round-unfinished`) carries the
 * issue's address as `ref`: saveRoundSettings on it finishes the round, and
 * creating again would list a second issue.
 */
export function createRound(input: NewRound): Promise<RoundRef> {
  return coded(async () => {
    const me = signedIn();
    const server = myNode();
    const value = storedSettings(input.settings);
    const title = input.title.trim();
    if (!title) throw pilotError('no-title', 'the round needs a question');
    // A community that does not say whether it is members-only gets no round.
    const { membersOnly } = await communityAccess(input.community);
    if (!membersOnly) throw pilotError('open-community', 'a round needs a members-only community');
    if ((await read(input.community, 'is_member', { agent: me })) !== true) throw pilotError('not-a-member', 'only members can start a round');
    const round = await createInitiativeOnChain({
      serverUrl: server,
      publicKey: me,
      communityId: input.community,
      details: { description: title, explanation: input.brief.trim(), links: [], countries: [] },
    });
    const ref: RoundRef = { server, agent: me, community: input.community, round };
    try {
      await (await roundIssue(ref)).write({ name: 'set_property', values: { key: ROUND_PROPERTY, value } });
    } catch (err) {
      // Only the answer got lost: the rules may stand, and "not saved" would be wrong.
      if (thrownCode(err) === 'no-answer' && (await rulesStand(ref))) return ref;
      throw Object.assign(pilotError('round-unfinished', 'the round was created, but its rules could not be saved', err), { ref });
    }
    return ref;
  });
}

export function saveRoundSettings(ref: RoundRef, settings: RoundSettings): Promise<void> {
  return coded(async () => {
    const me = signedIn();
    const value = storedSettings(settings);
    const issue = await roundIssue(ref);
    const state = await readIssue(issue);
    onlyOrganizer(state, me);
    if (state.properties[BALLOT_PROPERTY]) throw pilotError('voting-open', 'the rules are fixed once voting is open');
    await issue.write({ name: 'set_property', values: { key: ROUND_PROPERTY, value } });
  });
}

// ─── Coming in ──────────────────────────────────────────────────────────────

const hostOf = (ref: RoundRef): ContractHost => ({ server: ref.server, agent: ref.agent });
const holds = async (community: string): Promise<boolean> => (await myContracts()).some((c) => c.id === community);

// A members-only community tells a stranger nothing, not even that they have
// been let in: only a join that is accepted shows it. So once a person has
// asked to join (joinRound) and was refused, membership() tries that join
// again, without ever opening the node's page. Nobody is joined who did not ask.
const ASKED = 'gloki.pilot.asked';
const RETRY_MS = 10_000;
const askedHere = new Set<string>();
const triedAt = new Map<string, number>();
const askKey = (me: string, community: string): string => `${me} ${community}`.toLowerCase();

function storedAsks(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(ASKED) ?? '[]');
    return Array.isArray(list) ? list.filter((e): e is string => typeof e === 'string') : [];
  } catch {
    return [];
  }
}
function noteAsk(key: string, waiting: boolean): void {
  if (waiting) askedHere.add(key);
  else askedHere.delete(key);
  try {
    const others = storedAsks().filter((e) => e !== key);
    localStorage.setItem(ASKED, JSON.stringify(waiting ? [...others, key].slice(-50) : others));
  } catch {
    // A browser that keeps nothing remembers for this visit only.
  }
}

/**
 * Never asked again by itself, and told as it is: approved as someone else in the node's window (it would only
 * open again), sent without an answer (it may have gone through, and each wait takes minutes), or turned away for
 * this device's clock.
 */
const endsHere = (err: unknown): boolean => ['other-account', 'no-answer', 'clock'].includes(thrownCode(err) ?? '');

/** A node that has just joined is still replaying the community's history: its first answers can be refusals. */
async function onceReplayed<T>(ask: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await ask();
    } catch (err) {
      if (i === 9 || endsHere(err) || /approval/i.test(messageOf(err))) throw err;
      await pause(400);
    }
  }
}

export function membership(ref: RoundRef): Promise<Membership> {
  return coded(async () => {
    const me = signedIn();
    const key = askKey(me, ref.community);
    let justJoined = false;
    if (!(await holds(ref.community))) {
      const waiting = askedHere.has(key) || storedAsks().includes(key);
      if (!waiting || Date.now() - (triedAt.get(key) ?? 0) < RETRY_MS) return 'stranger';
      triedAt.set(key, Date.now());
      try {
        await join(ref.community, hostOf(ref), COMMUNITY, { quiet: true });
      } catch (err) {
        if (wrongClock(err)) throw err;
        return 'stranger'; // still refused, or the node did not answer: asked again next time
      }
      justJoined = true;
    }
    const standing = async (): Promise<Membership> => {
      if ((await read(ref.community, 'is_member', { agent: me })) === true) return 'member';
      return (await read(ref.community, 'is_let_in', { who: me })) === true ? 'letIn' : 'stranger';
    };
    try {
      return await (justJoined ? onceReplayed(standing) : standing());
    } catch (err) {
      // Held, but the community answers only its own: let in once, and kept out since.
      if (/members only/i.test(messageOf(err))) return 'stranger';
      throw err;
    }
  });
}

/** The link a newcomer sends a member, to be let in: the round's organize page, with their agent id. */
export function requestLink(ref: RoundRef): string {
  const path = `${roundPath(ref, 'organize')}?letIn=${signedIn()}`;
  return absoluteLink(path, window.location.origin, import.meta.env.BASE_URL);
}

/** The agent id in a bare id or a pilot request link; null for a link made for another community. */
function agentAsked(text: string, community: string): string | null {
  const bare = agentInRequest(text, community);
  if (bare) return bare;
  try {
    const link = new URL(text.trim());
    const [, inLink] = /\/round\/[^/]+\/[^/]+\/([^/]+)\/[^/]+\/organize\/?$/.exec(link.pathname) ?? [];
    if (inLink?.toLowerCase() !== community.toLowerCase()) return null;
    return agentInRequest(link.searchParams.get('letIn') ?? '', community);
  } catch {
    return null;
  }
}

/** Lets a person in, by their agent id or the request link they sent. The member's node asks for their passkey. */
export function letIn(ref: RoundRef, agent: string): Promise<void> {
  return coded(async () => {
    signedIn();
    const who = agentAsked(agent, ref.community);
    if (!who) throw pilotError('bad-agent', 'this is not a request for this community');
    await letIntoCommunity(ref.community, who);
  });
}

/**
 * Makes an invitation for one person: any member may (the community's `invite`),
 * not the organizer alone. Nothing is waited for before the call, because the
 * member's node opens its window inside their click.
 */
export function makePersonalInvite(ref: RoundRef): Promise<string> {
  return coded(() => {
    signedIn();
    return makeInvitation(ref.community);
  });
}

async function myProfileContract(): Promise<string> {
  const known = store.getState().user.digitalAgentContractId;
  if (known) return known;
  const found = findDigitalAgentContract((await myContracts(true, DIGITAL_AGENT.contractName)).map((c) => ({ id: c.id, name: c.name ?? '' }) as IContract));
  if (!found) throw pilotError('no-profile', 'give your name and country first');
  return found.id;
}

/**
 * Joins the community, enrolls the profile and takes a ballot paper. Does only
 * what is still missing, so a join that stopped half-way is finished by
 * calling it again. A `key` that lets nobody in any more is a refused join like
 * any other (`pilot/not-let-in`): from then on the person waits to be let in.
 */
export function joinRound(ref: RoundRef, key = ''): Promise<void> {
  return coded(async () => {
    const me = signedIn();
    const asked = askKey(me, ref.community);
    const enrolled = (await holds(ref.community)) && (await read(ref.community, 'is_member', { agent: me }).catch(() => false)) === true;
    if (!enrolled) {
      const profile = await myProfileContract();
      // A round's link does not say which source its community was made from: always the current one. A
      // community made by a build from before that source (22 December 2026) takes no new people.
      const enroll = () => joinCommunity({ contractId: ref.community, host: hostOf(ref), serverUrl: myNode(), profile, edition: 2, key });
      try {
        await enroll();
      } catch (err) {
        if (endsHere(err)) throw err;
        const message = messageOf(err);
        if (await holds(ref.community)) {
          // Joined; the enrolment came before the node was ready for it.
          await onceReplayed(enroll);
        } else if (/refused/i.test(message)) {
          const open = await answersVisitors(ref.community, hostOf(ref)).catch(() => null);
          if (open === null) throw pilotError('unreachable', 'the community could not be reached', err);
          if (open) throw pilotError('older-version', 'the community was made with an earlier version of the app', err);
          noteAsk(asked, true);
          throw pilotError('not-let-in', 'a member has to let you in first', err);
        } else throw err;
      }
    }
    noteAsk(asked, false);
    if (!secretVoteAvailable()) return; // a build without ballot boxes holds no vote
    try {
      await onceReplayed(() => ensureBallotPaper(ref.community));
    } catch (err) {
      if (endsHere(err)) throw err;
      throw pilotError('no-paper', 'you have joined, but your ballot paper could not be registered; try again', err);
    }
  });
}

/** Where the signed-in member's ballot paper is, from their own copy of the community. */
export function paperPlace(ref: RoundRef): Promise<PaperPlace> {
  return coded(async () => {
    const me = signedIn();
    try {
      return await placeOfPaper(await readPapers(ref.community, true), me);
    } catch (err) {
      if (err instanceof Error && err.name === NO_BALLOT_PAPERS) return 'none'; // from before ballot papers
      throw err;
    }
  });
}

/**
 * Takes a ballot paper on this device: the member's first, or a new one in
 * place of the one another device holds. Refused once the round has its
 * ballot: the list of voters is closed then, and goes by the paper before.
 */
export function takePaperHere(ref: RoundRef): Promise<void> {
  return coded(async () => {
    const me = signedIn();
    const state = await readIssue(await roundIssue(ref));
    if (phaseFrom(state, settingsOf(state)) !== 'writing') throw pilotError('voters-fixed', 'the list of voters is closed');
    if (!secretVoteAvailable()) throw pilotError('no-boxes', 'this app was built without ballot boxes');
    try {
      const place = await placeOfPaper(await readPapers(ref.community, true), me);
      // Another round's voter list may hold the paper this would replace.
      if (place === 'elsewhere' && (await secretVoteOpenIn(ref.community))) throw pilotError('other-vote-open', 'another secret vote of the community is open');
      if (place !== 'here') await takeBallotPaper(ref.community, place === 'elsewhere');
    } catch (err) {
      if (err instanceof Error && err.name === NO_BALLOT_PAPERS) throw pilotError('older-version', 'the community was made with an earlier version of the app', err);
      throw err;
    }
  });
}

export function listMembers(ref: RoundRef): Promise<Member[]> {
  return coded(async () => {
    signedIn();
    const [people, papers] = await Promise.all([
      peopleOf(ref.community),
      getBallotPapers(ref.community).catch((err: unknown) => {
        if (err instanceof Error && err.name === NO_BALLOT_PAPERS) return []; // from before ballot papers: nobody holds one
        throw err;
      }),
    ]);
    return people.map(({ agent, name, country }) => ({ agent, name, country, hasPaper: papers.some((p) => sameAgent(p.agent, agent)) }));
  });
}

// ─── Drafts ─────────────────────────────────────────────────────────────────

interface StoredProposal {
  id: string;
  text: string;
  author: string;
  timestamp: number;
  sources: unknown;
}

/** Every proposal as a draft, with its revision chain; names come later. */
async function draftsIn(issue: HostedContract, approvals: Record<string, Record<string, boolean>> = {}): Promise<Draft[]> {
  const proposals = Object.values((await issue.read({ name: 'get_proposals' })) as Record<string, StoredProposal>);
  const unnamed = (agent: string): Signer => ({ agent, name: '', country: '' });
  return linkRevisions(proposals.map((p): UnlinkedDraft => ({
    id: Number(p.id),
    ...splitDraftText(p.text),
    author: p.author,
    authorName: '',
    country: '',
    at: p.timestamp,
    replaces: typeof p.sources === 'string' ? replacesIn(p.sources) : null,
    // A person's word for their own draft is no co-signature.
    cosigners: Object.keys(approvals).filter((voter) => approvals[voter][p.id] && !sameAgent(voter, p.author)).map(unnamed),
  })));
}

export function listDrafts(ref: RoundRef): Promise<Draft[]> {
  return coded(async () => {
    const issue = await roundIssue(ref);
    const approvals = (await issue.read({ name: 'get_approvals' })) as Record<string, Record<string, boolean>>;
    const drafts = await draftsIn(issue, approvals);
    const who = await directory(ref.community, drafts.flatMap((d) => [d.author, ...d.cosigners.map((s) => s.agent)]));
    return drafts.map((d) => {
      const { name, country } = who(d.author);
      return { ...d, authorName: name, country, cosigners: d.cosigners.map((s) => who(s.agent)) };
    });
  });
}

const DRAFT_PROBLEMS = {
  'no-title': ['no-title', 'the draft needs a title'],
  'title-too-long': ['title-too-long', 'the title is too long'],
  'no-body': ['no-body', 'the draft needs a text'],
  'too-long': ['text-too-long', 'the draft is too long'],
} as const;

/** Writes the text as a proposal; `replaces` names the draft it revises. */
async function propose(issue: HostedContract, text: DraftText, settings: RoundSettings, replaces?: number): Promise<number> {
  const problem = draftProblem(text, settings);
  if (problem) {
    const [code, words] = DRAFT_PROBLEMS[problem];
    throw pilotError(code, words);
  }
  // The adapter stores `sources` as JSON, and reads it back the same way.
  const values = { text: joinDraftText(text), sources: replaces === undefined ? [] : replacesMark(replaces) };
  return newId(await issue.write({ name: 'add_proposal', values }));
}

function newId(answer: unknown): number {
  const id = Number(answer);
  if (!Number.isSafeInteger(id) || id < 1) throw pilotError('failed', 'the node did not say what it saved');
  return id;
}

function draftIn(drafts: Draft[], id: number): Draft {
  const draft = drafts.find((d) => d.id === id);
  if (!draft) throw pilotError('no-such-draft', 'there is no such draft');
  return draft;
}

/** The draft, when it is the newest of its chain. */
function liveDraft(drafts: Draft[], id: number): Draft {
  const draft = draftIn(drafts, id);
  if (!currentDrafts(drafts).includes(draft)) throw pilotError('draft-revised', 'this draft has a newer version');
  return draft;
}

export function addDraft(ref: RoundRef, text: DraftText): Promise<number> {
  return coded(async () => {
    const me = signedIn();
    const issue = await roundIssue(ref);
    const settings = await openForWriting(issue);
    if (!mayAddDraft(await draftsIn(issue), me, settings)) throw pilotError('too-many-drafts', 'you have as many drafts as the round allows');
    return propose(issue, text, settings);
  });
}

export function reviseDraft(ref: RoundRef, draftId: number, text: DraftText): Promise<number> {
  return coded(async () => {
    const me = signedIn();
    const issue = await roundIssue(ref);
    const settings = await openForWriting(issue);
    const draft = liveDraft(await draftsIn(issue), draftId);
    if (!sameAgent(draft.author, me)) throw pilotError('not-your-draft', 'only its author can revise a draft');
    return propose(issue, text, settings, draft.id);
  });
}

export function cosign(ref: RoundRef, draftId: number): Promise<void> {
  return coded(async () => {
    const me = signedIn();
    const issue = await roundIssue(ref);
    await openForWriting(issue);
    if (sameAgent(liveDraft(await draftsIn(issue), draftId).author, me)) throw pilotError('own-draft', 'nobody co-signs their own draft');
    await issue.write({ name: 'approve', values: { proposal_id: draftId } });
  });
}

export function withdrawCosign(ref: RoundRef, draftId: number): Promise<void> {
  return coded(async () => {
    const issue = await roundIssue(ref);
    await openForWriting(issue);
    draftIn(await draftsIn(issue), draftId); // the contract takes any number without a word
    await issue.write({ name: 'withdraw_approval', values: { proposal_id: draftId } });
  });
}

// ─── Talk and credit ────────────────────────────────────────────────────────

interface StoredComment {
  id: string;
  author: string;
  text: string;
  parentId: string;
  timestamp: number;
  category: string;
  deleted: boolean;
}

/** The issue's comments that still stand, in the order they were written. Pledges on its result are no part of a round's talk. */
async function commentsIn(issue: HostedContract): Promise<StoredComment[]> {
  const all = Object.values((await issue.read({ name: 'get_comments' })) as Record<string, StoredComment>);
  return withoutPledges(all).filter((c) => !c.deleted).sort((a, b) => Number(a.id) - Number(b.id));
}

const aboutDraft = (category: string): number | null => {
  const found = /^draft:(\d+)$/.exec(category);
  return found ? Number(found[1]) : null;
};

export function listComments(ref: RoundRef): Promise<RoundComment[]> {
  return coded(async () => {
    const comments = (await commentsIn(await roundIssue(ref))).filter((c) => c.category !== CREDIT_CATEGORY);
    const who = await directory(ref.community, comments.map((c) => c.author));
    return comments.map((c) => {
      const { name, country } = who(c.author);
      return {
        id: Number(c.id), author: c.author, authorName: name, country, text: c.text, at: c.timestamp,
        parentId: Number(c.parentId), about: aboutDraft(c.category),
      };
    });
  });
}

export function addComment(ref: RoundRef, comment: NewComment): Promise<number> {
  return coded(async () => {
    const text = comment.text.trim();
    if (!text) throw pilotError('empty-comment', 'the comment is empty');
    const issue = await roundIssue(ref);
    await openForWriting(issue);
    const category = comment.about ? `draft:${comment.about}` : '';
    return newId(await issue.write({ name: 'add_comment', values: { text, parent_id: comment.parentId ?? 0, category } }));
  });
}

/** Stored as a comment, and not writing: people choose how they are named once voting has closed (`creditProblem`). */
export function setCredit(ref: RoundRef, choice: CreditChoice): Promise<void> {
  return coded(async () => {
    if (!CREDIT_CHOICES.includes(choice)) throw pilotError('bad-credit', 'this is not one of the choices');
    const issue = await roundIssue(ref);
    const state = await readIssue(issue);
    const problem = creditProblem(phaseFrom(state, settingsOf(state)), recordRefOf(parsed(state.properties[RECORD_PROPERTY])) !== null);
    if (problem) throw pilotError(problem, 'names are chosen from the close of voting until the record is published');
    await issue.write({ name: 'add_comment', values: { text: choice, parent_id: 0, category: CREDIT_CATEGORY } });
  });
}

export function listCredits(ref: RoundRef): Promise<Credit[]> {
  return coded(async () => {
    const newest = new Map<string, Credit>();
    for (const c of await commentsIn(await roundIssue(ref))) {
      const choice = CREDIT_CHOICES.find((known) => known === c.text);
      if (c.category === CREDIT_CATEGORY && choice) newest.set(c.author.toLowerCase(), { agent: c.author, choice });
    }
    return [...newest.values()];
  });
}
