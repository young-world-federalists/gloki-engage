// A gloki-engage community: GlokiEngageCommunity.sol, deployed by its founder
// and made public. Members join it (as partners) and enroll in its member
// list; the list, not the contract's partners, is the community's membership.
// It also keeps a reference to each initiative, which lives on its creator's
// node (glokiEngageInitiative.ts).
//
// A community is open, or for its members only, as its founder chose when
// creating it. A members-only community is not made public and answers its
// members alone; a person joins it once a member has let them in by their
// agent id, or with an invitation a member made for one person; and its members get a reader pass, which opens its issues on
// their creators' nodes. The pass goes only to an issue the community itself
// lists, at the node it lists it on (issuePass): a link can name any node.
import { currentAgent, deploy, join, leave, myContracts, publicRead, read, write, type ContractHost } from '../ibc';
import { COMMUNITY, COMMUNITY_BEFORE } from '../contractSources';
import { coded, errorKind, reportError } from '../errorText';
import { clearDraft, readDraft, writeDraft } from '../drafts';
import { newInvitationKey, signInvitation, ticketOf } from '../../utils/invitationKey';
import { cleanAgents } from '../../utils/waitingList';
import { firstListings, type IssueListing as IssueRef } from './issueListing';
import type { IContract, IPartner } from '../interfaces';

// How a node lists a contract of this source (its root contract, "path:Name").
const COMMUNITY_CONTRACT = 'GlokiEngageCommunity.sol:GlokiEngageCommunity';

export interface CommunityDetails {
  name: string;
  description: string;
  createdAt?: number;
}

/** What an open community's issues take as their reader pass: none. */
export const NO_PASS = `0x${'00'.repeat(32)}`;

export interface CommunityAccess {
  membersOnly: boolean;
  /** The reader pass of a members-only community; NO_PASS for an open one. */
  pass: string;
}

const OPEN: CommunityAccess = { membersOnly: false, pass: NO_PASS };

function newPass(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `0x${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function isGlokiEngageCommunityContract(contract: Pick<IContract, 'contract'>): boolean {
  return contract.contract === COMMUNITY_CONTRACT;
}

/**
 * Deploys a community on the founder's node (silently under their trust), with the founder as its
 * first member. Resolves with its id once it is deployed, also when a members-only community could
 * not be set up then: opening it finishes the set-up, or offers to (see "A set-up cut short").
 */
export async function createCommunityOnChain({
  serverUrl,
  name,
  description,
  profile,
  membersOnly,
}: {
  serverUrl: string;
  name: string;
  description: string;
  profile?: string;
  membersOnly: boolean;
}): Promise<string> {
  const rest = { description, node: serverUrl, profile: profile ?? '' };
  if (!membersOnly) return deploy({ ...COMMUNITY, isPublic: true, name, args: { name, ...rest, members_only: false } });
  // While an invitation is open anyone may be a guest, and a guest's node is sent the deploy:
  // so it says the name alone, and the rest follows in a transaction, which guests are not sent.
  const id = await deploy({
    ...COMMUNITY,
    isPublic: false,
    name,
    args: { name, description: '', node: '', profile: '', members_only: true },
  });
  const settingUp = setUpNew(id, rest);
  beingSetUp.set(id, settingUp);
  await settingUp.finally(() => beingSetUp.delete(id));
  return id;
}

async function setUpNew(id: string, rest: SetUp): Promise<void> {
  writeDraft(id, SET_UP, rest);
  for (let tries = 0; tries < 3; tries++) {
    if (tries > 0) await new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      await setUp(id, rest);
      return;
    } catch (err) {
      reportError('createCommunity.setUp', err);
      // The founder's own no, or a window the browser blocked, is not asked again: the community's page has a button.
      if (['declined', 'windowClosed', 'popupBlocked', 'signedOut'].includes(errorKind(err))) return;
    }
  }
}

// ─── A set-up cut short ─────────────────────────────────────────────────────
// A members-only community is deployed first and set up second. Cut short in
// between (a closed tab, a node that stopped answering), it has no member and
// no pass, so it refuses everyone, its founder too; only the founder can set it
// up. Its name is in the deploy; what else the founder wrote is kept in the tab
// it was written in (drafts.ts, gone at sign-out). The reader pass is made
// anew at each try and never kept.

type SetUp = { description: string; node: string; profile: string };
const SET_UP = 'setUp';
const beingSetUp = new Map<string, Promise<void>>();

async function setUp(id: string, rest: SetUp, quiet = false): Promise<void> {
  try {
    await write(id, 'set_up', { reader_pass: newPass(), ...rest }, { quiet });
  } catch (err) {
    // An answer that was lost: an earlier try did get through.
    if (!/already set up/i.test(err instanceof Error ? err.message : '')) throw err;
  }
  clearDraft(id, SET_UP);
}

/**
 * Whether this is a community the signed-in person founded whose set-up never got through: their
 * node names them as its deployer, and their own copy refuses them all the same. A member whose copy
 * is still catching up is not its deployer, and a community from before (edition 1) was never set
 * up apart from its deploy. False when the node cannot say.
 */
export async function lacksSetUp(id: string): Promise<boolean> {
  try {
    const me = currentAgent();
    const it = (await myContracts()).find((c) => c.id === id);
    if (!me || !it || it.role !== 'partner' || !it.pid || !sameText(it.pid, me) || editionOf(it) !== 2) return false;
    return await read(id, 'get_access').then(() => false, (err) => errorKind(err) === 'refused');
  } catch {
    return false;
  }
}

const finishedWithoutWords = new Set<string>();
/** Whether this page finished a set-up without the description its founder may have written: it was not kept. */
export const lostItsDescription = (id: string): boolean => finishedWithoutWords.has(id);
/** The founder has read that, and put the notice away. */
export const noticedLostDescription = (id: string): void => void finishedWithoutWords.delete(id);

/** Sets up a community whose set-up was cut short. From a click, the founder's node may ask them; `quiet`, never. */
export async function finishSetUp(id: string, mine: Omit<SetUp, 'description'>, { quiet = false }: { quiet?: boolean } = {}): Promise<void> {
  const kept = readDraft<SetUp>(id, SET_UP);
  await setUp(id, { description: kept?.description ?? '', node: mine.node, profile: mine.profile || kept?.profile || '' }, quiet);
  if (!kept) finishedWithoutWords.add(id);
}

// The one try made for each community; "not one of these" is no try, and is looked at again.
const finishing = new Map<string, Promise<boolean>>();

/**
 * Finishes a set-up that was cut short, with no click behind it: once per community while the app is
 * open. Resolves true when the community can be read now. Never throws.
 */
export function finishSetUpQuietly(id: string, mine: Omit<SetUp, 'description'>): Promise<boolean> {
  let known = finishing.get(id);
  if (!known) {
    known = (async () => {
      if (!(await lacksSetUp(id))) {
        finishing.delete(id);
        return false;
      }
      // It may be being made at this moment, here or in another tab, with the words this one lacks.
      if (!readDraft(id, SET_UP)) await new Promise((resolve) => setTimeout(resolve, 6000));
      const underWay = beingSetUp.get(id);
      if (underWay) await underWay;
      if (await lacksSetUp(id)) await finishSetUp(id, mine, { quiet: true });
      return true;
    })().catch((err) => {
      reportError('community.finishSetUp', err);
      return false;
    });
    finishing.set(id, known);
  }
  return known;
}

// A community's access never changes, so it is asked once. Only its members
// can ask a members-only community. A community deployed before the choice
// existed has no such function, and is open. Any other failure (a node that
// does not answer, a person who is not a member) is not an answer: nothing is
// kept, and the caller decides. An issue is never created on a guess.
const access = new Map<string, Promise<CommunityAccess>>();

/** Whether a community the user holds is for its members only, and its reader pass. Fails when the community does not say. */
export function communityAccess(contractId: string): Promise<CommunityAccess> {
  let known = access.get(contractId);
  if (!known) {
    known = (read(contractId, 'get_access') as Promise<[boolean, string]>)
      .then(([membersOnly, pass]): CommunityAccess => (membersOnly ? { membersOnly: true, pass } : OPEN))
      .catch((err) => {
        if (/unknown method/i.test(err instanceof Error ? err.message : '')) return OPEN;
        access.delete(contractId);
        throw err;
      });
    access.set(contractId, known);
  }
  return known;
}

const sameText = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const sameNode = (a: string, b: string): boolean => {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
};

// Issues this browser created in a community, before the community lists them.
const created = new Set<string>();
const issueKey = (communityId: string, contract: string, host: ContractHost): string =>
  [communityId, contract, host.server, host.agent].join(' ').toLowerCase();

/** Notes an issue the user is creating in a community, so its pass reaches it before the community lists it. */
export function expectIssue(communityId: string, contract: string, host: ContractHost): void {
  created.add(issueKey(communityId, contract, host));
}

/**
 * The reader pass to show an issue: the community's, if the community lists
 * that issue on that node under that agent; otherwise none. The pass opens
 * every issue of the community, and an issue's address in a link can name any
 * node, so it is never sent on a link's word alone.
 */
export async function issuePass(communityId: string, contract: string, host: ContractHost): Promise<string> {
  // A person the community does not answer holds no pass.
  const { membersOnly, pass } = await communityAccess(communityId).catch(() => OPEN);
  if (!membersOnly) return NO_PASS;
  if (created.has(issueKey(communityId, contract, host))) return pass;
  const listed = (refs: IssueRef[]): boolean =>
    refs.some((r) => sameText(r.contract, contract) && sameText(r.agent, host.agent) && sameNode(r.address, host.server));
  if (listed(await listedIssues(communityId, false))) return pass;
  // The list this browser holds may be older than the issue.
  return listed(await listedIssues(communityId, true)) ? pass : NO_PASS;
}

// Each community's list as last read, for whoever cannot wait for a read.
const lastRefs = new Map<string, IssueRef[]>();

/** Where the community's list, as this browser last read it, says the issue is kept; null when it is not on it. */
export function listedHost(communityId: string, contract: string): ContractHost | null {
  const ref = lastRefs.get(communityId.toLowerCase())?.find((r) => sameText(r.contract, contract));
  return ref ? { server: ref.address, agent: ref.agent } : null;
}

const LISTED_FRESH_MS = 5000;
const listedByCommunity = new Map<string, { at: number; refs: Promise<IssueRef[]> }>();

/** A community's issue list, as asked a moment ago; `again` asks anew unless it was just asked. */
function listedIssues(communityId: string, again: boolean): Promise<IssueRef[]> {
  const known = listedByCommunity.get(communityId);
  if (known && (!again || Date.now() - known.at < LISTED_FRESH_MS)) return known.refs;
  const refs = getInitiativeRefs(communityId).catch(() => {
    listedByCommunity.delete(communityId);
    return [] as IssueRef[];
  });
  listedByCommunity.set(communityId, { at: Date.now(), refs });
  return refs;
}

/** Lets a person join a members-only community, by their agent id. */
export async function letIn(communityId: string, agent: string): Promise<void> {
  await write(communityId, 'let_in', { who: [agent] });
}

/**
 * Lets several people into a members-only community with one approval. At most 20.
 * The member's node opens its page inside the click that calls this.
 */
export async function letInMany(communityId: string, agents: string[]): Promise<void> {
  await write(communityId, 'let_in', { who: cleanAgents(agents) }, { ask: true });
}

// ─── Invitations ────────────────────────────────────────────────────────────
// A member approves one person ahead, with their passkey, when they make the
// invitation; the person who opens it comes in with no one at the other end.

/** Which source a community is of: 2 takes invitations that let a person in, 1 is from before them. */
export type CommunityEdition = 1 | 2;

/** The edition of a community the user holds. */
export async function communityEdition(contractId: string): Promise<CommunityEdition> {
  const it = (await myContracts()).find((c) => c.id === contractId);
  if (!it) throw coded('no such contract', 'not-found');
  return editionOf(it);
}

function editionOf(it: Awaited<ReturnType<typeof myContracts>>[number]): CommunityEdition {
  const abi = (it.abis?.[it.contract ?? ''] ?? []) as { name?: string }[];
  return abi.some((f) => f.name === 'accept_invitation') ? 2 : 1;
}

const HOUR = 3_600;
/**
 * How long an invitation lets its person in. While one is open, whoever holds a link of the community can
 * see which accounts are its members (never names, text or votes): so hours, not days (release test,
 * 31 December 2026; Eston chose "open for hours" the same evening). Only the node can close that fully.
 */
export const INVITATION_HOURS = 6;

/**
 * Makes an invitation for one person: the member's node asks them about it,
 * opening its page inside the click that calls this. Resolves with the key the
 * link carries.
 */
export async function makeInvitation(communityId: string): Promise<string> {
  const key = newInvitationKey();
  await write(communityId, 'invite', { ticket: ticketOf(key), valid_for: INVITATION_HOURS * HOUR }, { ask: true });
  return key;
}

/** The tickets of the member's own invitations that would still let someone in. */
export async function myOpenInvitations(communityId: string): Promise<string[]> {
  const mine = (await read(communityId, 'get_my_invitations')) as { ticket: string; until: string; used_by: string; taken_back: boolean }[];
  return (mine ?? [])
    .filter((i) => !i.taken_back && /^0x0+$/.test(i.used_by) && Number(i.until) * 1000 > Date.now())
    .map((i) => i.ticket);
}

/** Closes an invitation of the member's that no one has used. */
export async function takeBackInvitation(communityId: string, ticket: string): Promise<void> {
  await write(communityId, 'take_back_invitation', { ticket });
}

/** Closes an invitation by the key it was made with: one the member decided not to send. */
export async function withdrawInvitation(communityId: string, key: string): Promise<void> {
  await takeBackInvitation(communityId, ticketOf(key));
}

/**
 * Comes in with an invitation's key: as a guest, who may only show it, then
 * out again, so that the join as a partner can follow. Each step may be done
 * already, by a try that was cut short. An invitation that no longer lets
 * anyone in (used, ended, taken back) reads as a refused join.
 */
async function comeInWith(key: string, contractId: string, host: ContractHost, quiet: boolean): Promise<void> {
  const me = currentAgent();
  if (!me) throw coded('Not signed in to a node', 'signed-out');
  if (!(await myContracts()).some((c) => c.id === contractId)) {
    await join(contractId, host, COMMUNITY, { guest: true, quiet }); // refused when no invitation is open here at all
  }
  let closed: unknown = null;
  try {
    await write(contractId, 'accept_invitation', { ticket: ticketOf(key), ...signInvitation(key, me) }, { quiet });
  } catch (err) {
    if (!/this invitation/i.test(err instanceof Error ? err.message : '')) throw err;
    closed = err;
  }
  await leave(contractId, { quiet });
  if (closed) throw coded('The join was refused: this invitation is closed', 'refused', closed);
}

/** The community's details: from the user's copy, or from `host`'s public copy for a community the user hasn't joined. */
export async function getCommunityDetails({
  contractId,
  host,
}: {
  contractId: string;
  host?: ContractHost;
}): Promise<CommunityDetails | null> {
  const result = (await read(contractId, 'get_details', {}, { host })) as Record<string, unknown> | null;
  if (!result) return null;
  return {
    name: String(result.name ?? ''),
    description: String(result.description ?? ''),
    createdAt: Number(result.createdAt ?? 0) * 1000,
  };
}

/** The community's members, each with the node and profile contract that show their name. */
export async function getCommunityMembers(contractId: string): Promise<IPartner[]> {
  const members = (await read(contractId, 'get_members')) as { agent: string; node: string; profile: string }[];
  return (members ?? []).map((m) => ({ address: m.node, agent: m.agent, profile: m.profile }));
}

/** Each member and when they joined (ms), in the community's order. */
export async function getMemberTimes(contractId: string): Promise<{ agent: string; at: number }[]> {
  const members = (await read(contractId, 'get_members')) as { agent: string; at: number | string }[];
  return (members ?? []).map((m) => ({ agent: m.agent, at: Number(m.at) * 1000 }));
}

/** Whether `agent` is on the member list of a community the user holds. Fails when the community does not say. */
export async function isMember(contractId: string, agent: string): Promise<boolean> {
  return (await read(contractId, 'is_member', { agent })) === true;
}

/**
 * Joins a community through a member's node (unless already holding it), then
 * enrolls in its member list. `key`: the invitation's own, which lets its
 * person into a members-only community.
 */
export async function joinCommunity({
  contractId,
  host,
  serverUrl,
  profile,
  edition,
  key = '',
  quiet = false,
}: {
  contractId: string;
  host: ContractHost;
  serverUrl: string;
  profile: string;
  edition: CommunityEdition;
  key?: string;
  /** Never open the node's page, at any step: for a try with no click behind it. Throws when the join needs the person (`needsTrust`). */
  quiet?: boolean;
}): Promise<void> {
  const held = async (again: boolean) => (await myContracts(again)).find((c) => c.id === contractId);
  let mine = await held(false);
  if (!key && mine?.role === 'guest') {
    // Left a guest by an invitation's join that was cut short. A guest holds no copy and cannot join
    // again: out first. Asked anew before leaving, so that someone who is in by now never leaves.
    mine = await held(true);
    if (mine?.role === 'guest') {
      await leave(contractId, { quiet });
      mine = undefined;
    }
  }
  if (key && mine?.role !== 'partner') await comeInWith(key, contractId, host, quiet);
  if (!mine || (key && mine.role !== 'partner')) await join(contractId, host, edition === 2 ? COMMUNITY : COMMUNITY_BEFORE, { quiet });
  for (let tries = 0; ; tries++) {
    try {
      await write(contractId, 'enroll', { node: serverUrl, profile }, { quiet });
      return;
    } catch (err) {
      // A node that has just joined may not have caught up with the let-in yet.
      if (tries === 9 || !/for its members only/i.test(err instanceof Error ? err.message : '')) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

/**
 * Whether a community the user has not joined answers visitors: an open one
 * does, a members-only one answers no one but its members. A refused join of
 * an open community is then not a matter of being let in. Throws when the
 * node gave neither answer (it is away, or busy): that says nothing of the
 * community.
 */
export async function answersVisitors(contractId: string, host: ContractHost): Promise<boolean> {
  return read(contractId, 'get_details', {}, { host }).then(
    () => true,
    (err) => {
      if (/no public contract/i.test(err instanceof Error ? err.message : String(err))) return false;
      throw err;
    },
  );
}

/** What an open community shows a person who has not joined it. */
export interface OpenCommunity {
  name: string;
  description: string;
  /** Which source it is of, which joining needs (`joinCommunity`). */
  edition: CommunityEdition;
}

/** Whether a failed public read says that the contract answers no visitor (a members-only community). */
const answersNoVisitor = (err: unknown): boolean => /no public contract/i.test(err instanceof Error ? err.message : String(err));

/**
 * A community the person has not joined, as `host`'s public copy shows it: an
 * open one, with what joining it needs; null for a members-only one, which
 * answers no visitor and so tells nothing of itself. Throws when the node gave
 * neither answer (it is away, or busy): that says nothing of the community.
 * A public read only: it sends no pass and joins nothing.
 */
export async function openCommunityAt(contractId: string, host: ContractHost): Promise<OpenCommunity | null> {
  let details: Record<string, unknown> | null;
  try {
    details = (await publicRead(host, contractId, 'get_details')) as Record<string, unknown> | null;
  } catch (err) {
    if (answersNoVisitor(err)) return null;
    throw err;
  }
  // Only the source that takes invitations has this function: one from before does not know it.
  const edition: CommunityEdition = await publicRead(host, contractId, 'invitation_message', { who: `0x${'00'.repeat(20)}` }).then(
    () => 2 as const,
    (err) => {
      if (/unknown method/i.test(err instanceof Error ? err.message : String(err))) return 1 as const;
      throw err;
    },
  );
  return { name: String(details?.name ?? ''), description: String(details?.description ?? ''), edition };
}

// An issue a community once listed stays listed.
const knownListed = new Set<string>();

/**
 * Whether the community lists this issue, by the user's own copy of the
 * community; rejects when that copy cannot be read. A page learns an issue's community from its address, and an
 * address can pair an issue with any community: what depends on the pairing
 * (whose ballot papers a vote goes by) asks here first.
 */
export async function listsIssue(communityId: string, contract: string): Promise<boolean> {
  const key = `${communityId} ${contract}`.toLowerCase();
  if (knownListed.has(key)) return true;
  const listed = (refs: IssueRef[]): boolean => refs.some((r) => sameText(r.contract, contract));
  // A read that fails is not "not listed": it rejects, and the caller tries again later.
  const found = listed(await listedIssues(communityId, false)) || listed(await getInitiativeRefs(communityId));
  if (found) knownListed.add(key);
  return found;
}

/** A member's ballot paper: the public key of their identity for the community's secret votes. */
export interface BallotPaper {
  agent: string;
  x: bigint;
  y: bigint;
}

/** The name of the error a community from before ballot papers gives: it holds no secret votes. */
export const NO_BALLOT_PAPERS = 'NoBallotPapers';

const PAPERS_FRESH_MS = 3000;
const papersByCommunity = new Map<string, { at: number; papers: Promise<BallotPaper[]> }>();

/**
 * Every ballot paper the community's members registered, in order: a member's
 * last one is theirs, and the earlier ones stay because votes set up before go
 * by them. Read from the user's own copy of the community, so no other node
 * learns who looks. Several screens ask at once and share one reading.
 */
export function getBallotPapers(communityId: string, fresh = false): Promise<BallotPaper[]> {
  const known = papersByCommunity.get(communityId);
  if (known && !fresh && Date.now() - known.at < PAPERS_FRESH_MS) return known.papers;
  const papers = (read(communityId, 'get_ballot_papers') as Promise<{ agent: string; key_x: string; key_y: string }[]>)
    .then((list) => (list ?? []).map((p) => ({ agent: p.agent, x: BigInt(p.key_x), y: BigInt(p.key_y) })))
    .catch((err: unknown) => {
      papersByCommunity.delete(communityId);
      if (/unknown method/i.test(err instanceof Error ? err.message : '')) {
        const none = new Error('This community was created before ballot papers', { cause: err });
        none.name = NO_BALLOT_PAPERS;
        throw none;
      }
      throw err;
    });
  papersByCommunity.set(communityId, { at: Date.now(), papers });
  return papers;
}

/**
 * Registers the signed-in member's ballot paper. The first one is theirs for
 * the taking (the node signs it silently, like joining). A later one replaces
 * it for votes set up from then on, and their node asks them about it.
 */
export async function registerBallotPaper(communityId: string, key: { key_x: string; key_y: string }, replace: boolean): Promise<void> {
  try {
    await write(communityId, replace ? 'replace_ballot_paper' : 'take_ballot_paper', key);
  } finally {
    papersByCommunity.delete(communityId);
  }
}

/**
 * The community's references to its initiatives, one per issue: its first listing. Every reader of the
 * list goes through here, `issuePass` too, so a later listing of an issue by anyone changes nothing.
 */
export async function getInitiativeRefs(contractId: string): Promise<IssueRef[]> {
  const list = (await read(contractId, 'get_initiatives')) as { node: string; agent: string; contract_id: string; at: number | string }[];
  const refs = firstListings((list ?? []).map((r) => ({ address: r.node, agent: r.agent, contract: r.contract_id, at: Number(r.at) || 0 })));
  listedByCommunity.set(contractId, { at: Date.now(), refs: Promise.resolve(refs) });
  lastRefs.set(contractId.toLowerCase(), refs);
  return refs;
}

/** Records an initiative the signed-in member created, on their own node. */
export async function addInitiative(communityId: string, node: string, initiativeId: string): Promise<void> {
  await write(communityId, 'add_initiative', { node, contract_id: initiativeId });
}
