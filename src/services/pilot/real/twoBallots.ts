// The round's two secret polls on the real network (W2): one `SecretBallot`
// contract, poll 1 the deciding method, poll 2 the comparison (docs/PILOT.md,
// decision 6). Built on src/services/contracts/secretBallot.ts; every ballot
// rule in CLAUDE.md holds here. Implements `TwoBallotsApi` (types.ts).
//
// What asks whom, and when:
//   - readTwoBallots reads the round's link and each poll once (get_vote, the
//     same request for every member). Nothing here reads on a timer.
//   - checkBoxes asks the boxes, never the organizer's node. The page calls it
//     when it shows the open vote, for every member, voter or not.
//   - sendBallots asks the organizer's node nothing: it votes on the reading
//     the page already has. For two minutes after it, readTwoBallots answers
//     from that same reading, so no request that Send set off stands next to a
//     ballot's arrival. Then this page reads like every other member's.
//
// Every failure leaves with a code (`pilot/<code>: …`), as in round.ts.
import { contractRead, contractWrite } from '../../api';
import { currentAgent } from '../../ibc';
import { NO_BALLOT_PAPERS, getCommunityMembers, listsIssue } from '../../contracts/glokiEngageCommunity';
import { registerInitiativeHost } from '../../contracts/glokiEngageInitiative';
import {
  BOXES_DIFFER, BOXES_UNCHECKED, MIN_VOTERS, SCOPE_REPEATED, SECRET_BALLOT_PROPERTY,
  castSecretVote, checkWithEveryBox, countHere, countPoll, crowdOf, enrolmentOf, myBallot, myBallotCommitment, ownReading,
  readPapers, readSecretBallot, recountPoll, sealedHandinAvailable, secretVoteAvailable, setUpTwoPolls,
  type MyBallot, type SecretBallotState, type SecretPoll,
} from '../../contracts/secretBallot';
import { repeats } from '../../ballot/crowd';
import type { IMethod } from '../../interfaces';
import { voteClockReady, voteNow } from '../../pathway/voteClock';
import { labelFor, parseSettings, sameAgent } from '../rules';
import { coded, pilotError, signedIn } from './round';
import type {
  BallotKind, BallotLink, BallotReceipt, BoxCheck, PasteCode, PollState, PublicRecord, RecountVerdict, RoundRef, RoundResult, SendOptions, SendOutcome, SendProgress,
  TwoBallotChoices, TwoBallotSetup, TwoBallotState,
} from '../types';
import {
  QUIET_SECONDS, SHORTEST_VOTE, VOTER_TWICE, choiceProblem, choicesFrom, closingProblem, draftIdsOf, isCounted, keepsReading, linkVerdict, mergeChecks, namesTwice, numbersFor, onLedger,
  otherKind, pairProblem, parseLink, parseNoted, receiptCodeOf, rollProblem, roundResult, sameChoices, sameLink, sendPlan, statusOf, type Expected,
  type NotedPolls, type PollCount, type PollFacts,
} from './twoBallotsCore';

const BALLOT_PROPERTY = 'pilot_ballot';
const SETTINGS_PROPERTY = 'pilot_round';
/** What a round's ballot is called. It is public, so the round's own words stay with its members. */
const BALLOT_TITLE = 'Vote';
/** The contract's MAX_OPTIONS. */
const MOST_DRAFTS = 64;

/** Now, by the vote's clock (services/pathway/voteClock.ts): for everything the ledger or the boxes judge too. */
const seconds = (): number => voteNow() / 1000;
/** Now, by the device alone: for how long ago something happened on this page. */
const ownSeconds = (): number => Date.now() / 1000;
const messageOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

// ─── Errors ─────────────────────────────────────────────────────────────────

/** What secretBallot.ts says when a vote cannot be set up, as codes. */
const SET_UP: [RegExp, string, string][] = [
  [/without ballot boxes/i, 'no-boxes', 'this app was built without ballot boxes'],
  [/voters with a ballot paper|no ballot papers/i, 'too-few-voters', 'too few members hold a ballot paper'],
  [/ballot box agreed/i, 'box-refused', 'not every ballot box agreed to carry this vote'],
];

/** As `coded` in round.ts, with the ballots' own failures named first. */
const codedVote = <T>(work: () => Promise<T>): Promise<T> => coded(async () => {
  try {
    return await work();
  } catch (err) {
    const message = messageOf(err);
    if (message.startsWith('pilot/')) throw err;
    // The boxes' round is not out: the ballots cannot be read yet, by anyone.
    if ((err as { code?: unknown } | null)?.code === 'too-early') throw pilotError('not-counted', 'the ballots cannot be opened yet', err);
    const known = err instanceof Error && err.name === NO_BALLOT_PAPERS ? SET_UP[1] : SET_UP.find(([pattern]) => pattern.test(message));
    if (known) throw pilotError(known[1], known[2], err);
    throw err;
  }
});

// ─── The first link this device saw ─────────────────────────────────────────

const SEEN_NAME = 'gloki.pilot.ballots';

function seenLinks(): Record<string, unknown> {
  try {
    const value = JSON.parse(localStorage.getItem(SEEN_NAME) ?? '{}') as unknown;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const firstLink = (round: string): BallotLink | null => parseLink(seenLinks()[round]);

/**
 * Notes, on this device, the ballot a round votes by: the first one stays.
 * With it, which draft each number of a ballot is for (the same for everyone):
 * unsentChoices reads it after a reload.
 */
function rememberLink(round: string, link: BallotLink, { decides, draftIds }: NotedPolls): void {
  const first = firstLink(round);
  if (first && (!sameLink(first, link) || parseNoted(seenLinks()[round]))) return;
  localStorage.setItem(SEEN_NAME, JSON.stringify({ ...seenLinks(), [round]: { ...(first ?? link), decides, draftIds } }));
}

// ─── Reading ────────────────────────────────────────────────────────────────

/** A poll as read, with what this device works out from it. */
interface PollReading {
  state: SecretBallotState;
  poll: SecretPoll;
  digest: string;
  facts: PollFacts;
}

interface Pair {
  link: BallotLink;
  deciding: PollReading;
  comparison: PollReading;
  draftIds: number[];
  /** When it was asked for, by the device's own clock: how old it is stays right when the vote's clock is corrected. */
  askedAt: number;
}

/** A round's vote as this page last read it, for the signed-in member. */
interface Vote extends Pair {
  decides: BallotKind;
  onRoll: boolean;
  /** Members who hold the ballot paper the roll names for them: the crowd a ballot hides in. */
  peers: number;
  /** Members with a ballot paper, none of whose papers is on the roll. */
  absent: number;
  /** Everyone with a paper on the roll. */
  voters: string[];
}

type Look = { vote: Vote } | { state: TwoBallotState };

const votes = new Map<string, Vote>();
/**
 * Until when, in seconds of the device's own clock, a round is not read again:
 * Send was pressed on this page. The vote's clock can be put right meanwhile,
 * which must neither end the quiet early nor stretch it.
 */
const quiet = new Map<string, number>();
const quietLeft = (key: string): number => (quiet.get(key) ?? 0) - ownSeconds();
/** The boxes' last answer, by the digest of the vote it was about. */
const checks = new Map<string, BoxCheck>();

const pageKey = (round: string, agent: string): string => `${round} ${agent}`.toLowerCase();
const checkOf = (p: PollReading): BoxCheck => checks.get(p.digest) ?? 'unknown';
const polls = (pair: Pair): PollReading[] => [pair.deciding, pair.comparison];
const byKind = (pair: Pair, kind: BallotKind): PollReading => (pair.deciding.poll.kind === kind ? pair.deciding : pair.comparison);

const without = (status: 'none' | 'unusable', link: BallotLink | null = null, reason?: string, cause?: TwoBallotState['cause']): Look => ({
  state: { status, ...(reason ? { reason } : {}), ...(cause ? { cause } : {}), link, rollSize: 0, onRoll: null, approval: null, quadratic: null },
});

async function readPoll(link: BallotLink, poll: number): Promise<PollReading | null> {
  const state = await readSecretBallot({ contract: link.contract, server: link.server, agent: link.agent, poll }, true);
  const p = state.poll;
  // A roll that repeats a voter has no root, so this device has no reading of its own to hold against the boxes: pairProblem refuses it.
  const own = repeats(state.commitments) ? { digest: '', scope: p?.poll.scope ?? 0n } : await ownReading(state);
  if (!p || !own) return null;
  return {
    state, poll: p, digest: own.digest,
    facts: {
      poll: p.id, kind: p.kind, labels: p.labels, credits: p.credits, minRoll: p.minRoll,
      closesAt: p.closesAt, opensAt: p.opensAt, openingEndsAt: p.openingEndsAt, cast: p.cast, counted: p.counted, spoiled: p.spoiled,
      safe: p.safe, subject: state.subject, scope: p.poll.scope, ownScope: own.scope, roll: state.commitments,
    },
  };
}

/** Both polls of a link, each read once and held against what the round says. A string says why they are not its vote. */
async function readPair(link: BallotLink, expected: Expected): Promise<Pair | string> {
  const askedAt = ownSeconds();
  const [deciding, comparison] = await Promise.all([readPoll(link, link.deciding), readPoll(link, link.comparison)]);
  if (!deciding || !comparison) return 'the ballot does not hold two polls this app can read';
  const problem = pairProblem(deciding.facts, comparison.facts, expected);
  const draftIds = draftIdsOf(deciding.poll.labels);
  if (problem || !draftIds) return problem ?? 'the polls\' labels are not drafts';
  return { link, deciding, comparison, draftIds, askedAt };
}

async function properties(ref: RoundRef, agent: string): Promise<Record<string, string>> {
  registerInitiativeHost(ref.round, ref.server, ref.agent, ref.community);
  const values: unknown = await contractRead({
    serverUrl: ref.server, publicKey: agent, contractId: ref.round, method: { name: 'get_properties', values: {} } as IMethod,
  });
  return (values ?? {}) as Record<string, string>;
}

/** The round's vote: as last read where it cannot have changed, or must not be asked for now; read again otherwise. */
async function look(ref: RoundRef): Promise<Look> {
  const agent = signedIn();
  const key = pageKey(ref.round, agent);
  // Asks nothing: it waits, three seconds at most, for what the page asked its own site when it opened.
  await voteClockReady();
  const last = votes.get(key);
  const now = seconds();
  if (last && keepsReading(last.deciding.facts, last.comparison.facts, now - (ownSeconds() - last.askedAt), now + quietLeft(key), now)) return { vote: last };

  const props = await properties(ref, agent);
  const verdict = linkVerdict(props[BALLOT_PROPERTY], firstLink(ref.round), secretVoteAvailable());
  if (verdict.status === 'none') return without('none');
  if (verdict.status === 'unusable') return without('unusable', verdict.link, verdict.reason);
  const { link } = verdict;
  // Every ballot of a round leaves sealed (send), so a build that cannot seal one offers no vote.
  if (!(await sealedHandinAvailable())) return without('unusable', link, 'this build names no two ballot boxes with hand-in keys');
  const settings = parseSettings(props[SETTINGS_PROPERTY]);
  if (!settings) return without('unusable', link, 'the round\'s settings cannot be read');
  // The papers must be those of the round's own community, not of whichever community an address names.
  if (!(await listsIssue(ref.community, ref.round))) return without('unusable', link, 'the community does not list this round');
  const pair = await readPair(link, { decides: settings.decides, credits: settings.credits, round: ref.round });
  // What this page read before no longer counts either, but for a ballot that is on its way: Send needs its quiet.
  const badList = (reason: string, cause: TwoBallotState['cause']): Look => {
    if (quietLeft(key) <= 0) votes.delete(key);
    return without('unusable', link, reason, cause);
  };
  if (typeof pair === 'string') return pair === VOTER_TWICE ? badList(pair, 'voter-list') : without('unusable', link, pair);

  // From the member's own copy of the community. Everyone with a ballot paper may vote in a round, verified or not.
  let vote: Vote;
  try {
    const readCrowd = async (fresh: boolean) => {
      const [papers, members] = await Promise.all([readPapers(ref.community, fresh), getCommunityMembers(ref.community)]);
      return { papers, crowd: crowdOf(pair.deciding.state, papers, members.map((m) => m.agent)) };
    };
    let { papers, crowd } = await readCrowd(false);
    // The papers may have been read before the last one was registered: asked again before the list is called wrong.
    if (rollProblem(crowd)) ({ papers, crowd } = await readCrowd(true));
    if (namesTwice(pair.deciding.state.commitments, papers.papers)) return badList(VOTER_TWICE, 'voter-list');
    // Not proof of a bad list: this device's copy of the community may be behind the organizer's.
    const unknown = rollProblem(crowd);
    if (unknown) return badList(unknown, 'voter-unknown');
    vote = {
      ...pair,
      decides: settings.decides,
      onRoll: (await enrolmentOf(pair.deciding.state, papers, agent)) === 'here',
      peers: crowd.peers,
      absent: crowd.absent,
      voters: papers.papers.filter((p) => pair.deciding.state.commitments.includes(p.commitment)).map((p) => p.agent),
    };
  } catch (err) {
    if (err instanceof Error && err.name === NO_BALLOT_PAPERS) return without('unusable', link, 'this community has no ballot papers');
    throw err;
  }
  rememberLink(ref.round, link, vote);
  // A ballot may have been handed in while this was being read: the page keeps what it voted on.
  if (quietLeft(key) > 0 && votes.has(key)) return { vote: votes.get(key)! };
  votes.set(key, vote);
  return { vote };
}

const peersNeeded = (vote: Vote): number => Math.max(vote.deciding.poll.minRoll, vote.comparison.poll.minRoll, MIN_VOTERS);

// ─── Receipts ───────────────────────────────────────────────────────────────

/** A random key of this browser's, kept here: receipt codes are made with it, so that nobody else can match one to a ballot. */
function receiptKey(agent: string): string {
  const name = `gloki.pilot.receiptKey.${agent.toLowerCase()}`;
  const stored = localStorage.getItem(name);
  if (stored && /^[0-9a-f]{64}$/.test(stored)) return stored;
  const made = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(name, made);
  return localStorage.getItem(name) ?? made;
}

const keptOf = (p: PollReading, agent: string): MyBallot | null => myBallot(p.state, agent);

/** This device's receipt for a ballot a box took, or that is on the ledger (handed in by hand). */
function receiptOf(vote: Vote, p: PollReading, agent: string): BallotReceipt | null {
  const kept = keptOf(p, agent);
  const commitment = myBallotCommitment(p.state.link, agent);
  if (!kept || !commitment || (kept.sentAt === 0 && !kept.recorded)) return null;
  return {
    kind: p.poll.kind,
    poll: p.poll.id,
    // One handed in by hand has no time of its own: the time it was seen on the ledger.
    sentAt: Math.round((kept.sentAt || p.state.readAt) * 1000),
    receiptCode: receiptCodeOf(receiptKey(agent), commitment),
    ...choicesFrom(p.poll.kind, kept.choices, vote.draftIds),
    onLedger: onLedger(kept, p.state.readAt, p.poll.closesAt),
  };
}

const receiptsOf = (vote: Vote, agent: string): BallotReceipt[] =>
  polls(vote).map((p) => receiptOf(vote, p, agent)).filter((r): r is BallotReceipt => r !== null);

// ─── TwoBallotsApi ──────────────────────────────────────────────────────────

/** Why a ballot would stand among too few others, or null. */
function crowdProblem(vote: Vote): string | null {
  if (vote.peers >= peersNeeded(vote)) return null;
  return `only ${vote.peers} members on the voter list hold the ballot paper it names; ${peersNeeded(vote)} are needed`;
}

export function readTwoBallots(ref: RoundRef): Promise<TwoBallotState> {
  return codedVote(async () => {
    const found = await look(ref);
    if ('state' in found) return found.state;
    const { vote } = found;
    const agent = signedIn();
    const now = seconds();
    const status = statusOf(vote.deciding.facts, vote.comparison.facts, now);
    // Someone who has voted still sees the vote when others have replaced their papers since.
    const crowd = status === 'open' && receiptsOf(vote, agent).length === 0 ? crowdProblem(vote) : null;
    if (crowd) return { status: 'unusable', reason: crowd, link: vote.link, rollSize: vote.deciding.state.commitments.length, onRoll: vote.onRoll, approval: null, quadratic: null };
    const stateOf = (p: PollReading): PollState => ({
      kind: p.poll.kind,
      poll: p.poll.id,
      deciding: p === vote.deciding,
      draftIds: vote.draftIds,
      labels: p.poll.labels,
      credits: p.poll.kind === 'quadratic' ? p.poll.credits : 0,
      closesAt: p.poll.closesAt * 1000,
      cast: p.poll.cast,
      counted: isCounted(p.facts, now),
      myReceipt: receiptOf(vote, p, agent),
      boxCheck: checkOf(p),
    });
    return {
      status,
      link: vote.link,
      rollSize: vote.deciding.state.commitments.length,
      onRoll: vote.onRoll,
      absent: vote.absent,
      voters: vote.voters,
      approval: stateOf(byKind(vote, 'approval')),
      quadratic: stateOf(byKind(vote, 'quadratic')),
    };
  });
}

/** The vote as this page last read it, without asking anyone; reads it only when the page has not yet. */
async function shown(ref: RoundRef): Promise<Vote | null> {
  const last = votes.get(pageKey(ref.round, signedIn()));
  if (last) return last;
  const found = await look(ref);
  return 'vote' in found ? found.vote : null;
}

const checking = new Map<string, Promise<BoxCheck>>();

/**
 * Both boxes must answer, and match this device's reading of both polls, for
 * `agree`: stricter than the full app's vote, which is content with one. An
 * `agree` is not asked for again while the reading stays the same.
 */
export function checkBoxes(ref: RoundRef): Promise<BoxCheck> {
  return codedVote(async () => {
    const vote = await shown(ref);
    if (!vote || seconds() >= vote.deciding.poll.closesAt) return 'unknown';
    const pair = polls(vote);
    const merged = () => mergeChecks(checkOf(vote.deciding), checkOf(vote.comparison));
    if (merged() === 'agree') return 'agree';
    const key = pair.map((p) => p.digest).join(' ');
    let going = checking.get(key);
    if (!going) {
      going = (async () => {
        pair.forEach((p) => checks.set(p.digest, 'checking'));
        const answers = await checkWithEveryBox(pair.map((p) => p.state)).catch((err: unknown) => {
          console.error('Failed to ask the ballot boxes about the vote:', err);
          return pair.map(() => 'unreachable' as const);
        });
        pair.forEach((p, i) => checks.set(p.digest, answers[i]));
        return merged();
      })().finally(() => checking.delete(key));
      checking.set(key, going);
    }
    return going;
  });
}

type Failure = SendOutcome['failed'][number];

const REFUSALS = new Set([BOXES_DIFFER, BOXES_UNCHECKED, SCOPE_REPEATED]);

/** Why making a ballot failed. The proof's files come over the network the first time. */
function reasonOf(err: unknown): Failure['reason'] {
  const code = (err as { code?: unknown } | null)?.code;
  if (err instanceof Error && REFUSALS.has(err.name)) return 'refused';
  // The proof code's own word, by the clock: no box was asked.
  if (code === 'poll-closed') return 'closed-here';
  if (code === 'roll-too-small' || code === 'invalid-choices' || code === 'unsafe-timelock' || code === 'not-on-roll') return 'refused';
  return /failed to fetch|networkerror|load failed/i.test(messageOf(err)) ? 'network' : 'unknown';
}

/** One Send at a time per person and round, over all of this browser's tabs. */
const oneAtATime = <T>(name: string, run: () => Promise<T>): Promise<T> =>
  navigator.locks ? (navigator.locks.request(`gloki.pilot.send ${name}`, run) as Promise<T>) : run();

const sending = new Map<string, Promise<SendOutcome>>();

/**
 * Runs a Send with the organizer's node left alone while it lasts and for
 * QUIET_SECONDS after it, however it ended: a Send that is refused before
 * anything is made must not read the polls at once either, since nobody else's
 * page does at that moment.
 *
 * Why any quiet remains: the page looks at the vote again right after a Send,
 * and the person usually leaves the vote page then. A read set off by that
 * would reach the node seconds after the boxes took the ballot, and in the
 * last minutes before the close next to its arrival on the ledger. The price:
 * someone who opens another page of the round in this tab within these two
 * minutes is not seen to read the polls, where a member who has not voted
 * would be. It must stay short, and never follow the time a ballot is due.
 */
async function quietly<T>(key: string, run: () => Promise<T>): Promise<T> {
  quiet.set(key, Infinity);
  try {
    return await run();
  } finally {
    quiet.set(key, ownSeconds() + QUIET_SECONDS);
  }
}

export function sendBallots(
  ref: RoundRef,
  choices: TwoBallotChoices,
  onProgress: (progress: SendProgress) => void,
  options: SendOptions = {},
): Promise<SendOutcome> {
  const agent = currentAgent();
  const vote = agent ? votes.get(pageKey(ref.round, agent)) : undefined;
  // Nothing to vote on: the page has not read the vote. It is not read here: that request would stand next to the ballot's arrival.
  if (!agent || !vote) return Promise.resolve({ sent: [], failed: [{ kind: 'approval', reason: 'refused' }, { kind: 'quadratic', reason: 'refused' }], receipts: [] });
  const key = pageKey(ref.round, agent);
  // A second tap joins the Send that is running.
  let going = sending.get(key);
  if (!going) {
    going = oneAtATime(key, () => quietly(key, () => send(ref, vote, agent, choices, onProgress, options)))
      .finally(() => sending.delete(key));
    sending.set(key, going);
  }
  return going;
}

async function send(ref: RoundRef, vote: Vote, agent: string, choices: TwoBallotChoices, onProgress: (progress: SendProgress) => void, options: SendOptions): Promise<SendOutcome> {
  const kinds: BallotKind[] = options.decidingOnly ? [vote.decides] : [vote.decides, otherKind(vote.decides)];
  const failed: Failure[] = [];
  const code = (kind: BallotKind): Pick<Failure, 'pasteCode'> => {
    const kept = keptOf(byKind(vote, kind), agent);
    // Only the sealed text: the other one opens the ballot to the box it is pasted at.
    return kept?.page && !kept.used ? { pasteCode: kept.code } : {};
  };
  const outcome = (): SendOutcome => {
    const receipts = receiptsOf(vote, agent).filter((r) => kinds.includes(r.kind) && !failed.some((f) => f.kind === r.kind));
    return { sent: receipts.map((r) => r.kind), failed, receipts };
  };
  const progress = (step: SendProgress['step'], fraction: number, kind?: BallotKind) => {
    try {
      onProgress({ step, fraction, ...(kind ? { kind } : {}) });
    } catch (err) {
      console.error('The progress line failed:', err);
    }
  };

  progress('checking', 0);
  await voteClockReady();
  const asked = (kind: BallotKind) => numbersFor(kind, choices, vote.draftIds);
  const planOf = (kind: BallotKind) => {
    const p = byKind(vote, kind);
    return sendPlan(keptOf(p, agent), asked(kind), p.state.readAt);
  };
  // A ballot a box already has is left alone. Asked for with other choices (a second tab, an old page), it is refused:
  // answered as sent, the person would take their new choices for the ones that count.
  let todo = kinds.filter((kind) => planOf(kind) !== 'sent');
  for (const kind of kinds) {
    if (!todo.includes(kind) && !sameChoices(keptOf(byKind(vote, kind), agent)!, asked(kind))) failed.push({ kind, reason: 'refused' });
  }
  if (todo.length === 0) {
    if (failed.length === 0) progress('done', 1);
    return outcome();
  }
  const open = seconds() < vote.deciding.poll.closesAt;
  // The boxes' answer is the one the page got when it showed the vote: nobody is asked now. No ballot is made
  // without both; one that is made already had it then, so it goes again unless a box now differs.
  const answers = todo.map((kind) => checkOf(byKind(vote, kind)));
  const unasked = todo.filter((kind) => planOf(kind) === 'make' && checkOf(byKind(vote, kind)) !== 'agree');
  const valid = todo.every((kind) => choiceProblem(kind, choices, vote.draftIds, byKind(vote, kind).poll.credits) === null);
  const refused = !open || !valid || !vote.onRoll || !!crowdProblem(vote) || answers.includes('differ');
  // Without the boxes' answer nothing is made either, but that is no refusal: they are away, and it can be tried again.
  for (const kind of refused ? todo : unasked) failed.push(open ? { kind, reason: refused ? 'refused' : 'box', ...code(kind) } : { kind, reason: 'closed-here' });
  todo = refused ? [] : todo.filter((kind) => !unasked.includes(kind));
  if (todo.length === 0) return outcome();
  // Every ballot is made and kept first, then all are handed in. castSecretVote claims the poll's scope before it
  // makes one, keeps it before anything is sent, and hands a kept one in as it is.
  for (const [i, kind] of [...todo].entries()) {
    const plan = planOf(kind);
    if (plan === 'other-choices') {
      failed.push({ kind, reason: 'refused' });
      continue;
    }
    if (plan !== 'make') continue;
    progress('proving', 0.1 + (0.6 * i) / todo.length, kind);
    try {
      await castSecretVote(byKind(vote, kind).state, ref.community, asked(kind), undefined, false, { sealedOnly: true });
    } catch (err) {
      console.error(`Failed to make the ${kind} ballot:`, err);
      failed.push({ kind, reason: reasonOf(err), ...code(kind) });
    }
  }
  todo = todo.filter((kind) => !failed.some((f) => f.kind === kind));
  progress('sealing', 0.7);
  for (const [i, kind] of todo.entries()) {
    progress('sending', 0.75 + (0.25 * i) / todo.length, kind);
    try {
      const how = await castSecretVote(byKind(vote, kind).state, ref.community, asked(kind), undefined, true, { sealedOnly: true });
      if (how === 'sent') continue;
      if (how === 'used') failed.push({ kind, reason: 'refused' });
      else if (how === 'closed') failed.push({ kind, reason: 'closed' });
      else if (seconds() >= vote.deciding.poll.closesAt) failed.push({ kind, reason: 'closed-here' });
      else failed.push({ kind, reason: navigator.onLine === false ? 'network' : 'box', ...code(kind) });
    } catch (err) {
      console.error(`Failed to hand in the ${kind} ballot:`, err);
      failed.push({ kind, reason: reasonOf(err), ...code(kind) });
    }
  }
  // Both polls close at the same time: once one ballot met the close, the other cannot go again either.
  const closed = (['closed', 'closed-here'] as const).find((reason) => failed.some((f) => f.reason === reason));
  if (closed) {
    failed.forEach((f, i) => { if (f.reason !== 'refused') failed[i] = { kind: f.kind, reason: closed }; });
  }
  if (failed.length === 0) progress('done', 1);
  return outcome();
}

export function myReceipts(ref: RoundRef): Promise<BallotReceipt[]> {
  return codedVote(async () => {
    const vote = await shown(ref);
    return vote ? receiptsOf(vote, signedIn()) : [];
  });
}

export function openBallots(ref: RoundRef): Promise<void> {
  return codedVote(async () => {
    const found = await look(ref);
    if ('state' in found) throw found.state.status === 'none' ? pilotError('no-ballot', 'this round has no ballot yet') : pilotError('bad-ballot-link', found.state.reason ?? 'this round\'s ballot cannot be used here');
    const { vote } = found;
    if (seconds() < vote.deciding.poll.opensAt) throw pilotError('not-counted', 'the ballots cannot be opened yet');
    for (const p of polls(vote)) {
      if (p.poll.counted + p.poll.spoiled < p.poll.cast) await countPoll(p.state.link, p.poll);
    }
  });
}

const ledgerCount = (p: PollReading): PollCount => ({ totals: p.poll.totals, cast: p.poll.cast, counted: p.poll.counted, spoiled: p.poll.spoiled });

/** A comparison nobody opened in the time for it is settled too: as not counted. */
const isSettled = (p: PollReading, now: number): boolean => isCounted(p.facts, now) || now >= p.poll.openingEndsAt;

export function readResult(ref: RoundRef): Promise<RoundResult | null> {
  return codedVote(async () => {
    const found = await look(ref);
    if ('state' in found) return null;
    const { vote } = found;
    const now = seconds();
    if (!isCounted(vote.deciding.facts, now)) return null;
    const comparison = isSettled(vote.comparison, now) ? ledgerCount(vote.comparison) : null;
    return roundResult(vote.decides, vote.draftIds, ledgerCount(vote.deciding), comparison, vote.deciding.state.commitments.length);
  });
}

async function recountPair(pair: Pair): Promise<RecountVerdict> {
  const now = seconds();
  if (!polls(pair).every((p) => isCounted(p.facts, now))) return { state: 'pending' };
  try {
    const found = await Promise.all(polls(pair).map((p) => recountPoll(p.state)));
    const differs = polls(pair).filter((_, i) => !found[i].agrees).map((p) => p.poll.kind);
    const byHand = found.reduce((sum, r) => sum + (r.byHand ?? 0), 0);
    return {
      state: differs.length === 0 ? 'matches' : 'differs',
      at: Date.now(),
      ballots: found.reduce((sum, r) => sum + r.ballots, 0),
      ...(byHand > 0 ? { byHand } : {}),
      ...(differs.length > 0 ? { detail: `the count differs for: ${differs.join(', ')}` } : {}),
    };
  } catch (err) {
    return { state: 'unavailable', detail: messageOf(err) };
  }
}

export async function recount(ref: RoundRef): Promise<RecountVerdict> {
  try {
    const found = await look(ref);
    if ('state' in found) return found.state.status === 'none' ? { state: 'pending' } : { state: 'unavailable', detail: found.state.reason };
    return await recountPair(found.vote);
  } catch (err) {
    return { state: 'unavailable', detail: messageOf(err) };
  }
}

export function setUpTwoBallots(ref: RoundRef, setup: TwoBallotSetup): Promise<BallotLink> {
  return codedVote(async () => {
    const agent = signedIn();
    // The ballot lives on the organizer's own node: a co-author elsewhere would link to a node that does not hold it.
    if (!sameAgent(agent, ref.agent)) throw pilotError('not-organizer', 'only the round\'s organizer can open its ballots');
    if (!(await sealedHandinAvailable())) throw pilotError('no-boxes', 'this app was built without two ballot boxes to seal a ballot between');
    const props = await properties(ref, agent);
    const settings = parseSettings(props[SETTINGS_PROPERTY]);
    if (!settings) throw pilotError('not-a-round', 'the round\'s settings cannot be read');
    // Two ballots about one issue share their scopes: a round has one, whichever way it was set up.
    const taken = (p: Record<string, string>) => !!p[BALLOT_PROPERTY]?.trim() || !!p[SECRET_BALLOT_PROPERTY]?.trim();
    if (taken(props) || firstLink(ref.round)) throw pilotError('already-open', 'this round already has its ballots');
    const labels = setup.drafts.map(labelFor);
    if (labels.length === 0) throw pilotError('no-drafts', 'the ballot needs at least one draft');
    const draftIds = draftIdsOf(labels);
    if (!draftIds) throw pilotError('failed', 'a draft is listed twice, or has no number');
    if (labels.length > MOST_DRAFTS) throw pilotError('ballot-too-long', `a ballot holds at most ${MOST_DRAFTS} drafts`);
    await voteClockReady();
    // Both polls close when the round says, and are open long enough for ballots to go on the ledger together. A dev build may try short votes.
    const problem = closingProblem(setup.closesAt, Date.parse(settings.voteCloses), voteNow(), import.meta.env.DEV ? 0 : SHORTEST_VOTE);
    if (problem) throw pilotError(problem, `voting cannot close at ${setup.closesAt} (the round says ${settings.voteCloses})`);
    const members = await getCommunityMembers(ref.community);
    const contract = await setUpTwoPolls({
      subject: ref.round,
      communityId: ref.community,
      title: BALLOT_TITLE,
      voters: members.map((m) => m.agent),
      labels,
      kinds: settings.decides === 'approval' ? ['approval', 'quadratic'] : ['quadratic', 'approval'],
      credits: settings.credits,
      closesAt: Math.floor(setup.closesAt / 1000),
    }, ref.server);
    // Setting up took a while: the round must still say what the polls were made for.
    const after = await properties(ref, agent);
    const still = parseSettings(after[SETTINGS_PROPERTY]);
    if (taken(after)) throw pilotError('already-open', 'this round already has its ballots');
    if (still?.decides !== settings.decides || still.credits !== settings.credits || still.voteCloses !== settings.voteCloses) {
      throw pilotError('settings-changed', 'the round\'s settings changed while its ballots were being opened');
    }
    const link: BallotLink = { v: 1, contract, server: ref.server, agent, deciding: 1, comparison: 2 };
    await contractWrite({
      serverUrl: ref.server, publicKey: agent, contractId: ref.round,
      method: { name: 'set_property', values: { key: BALLOT_PROPERTY, value: JSON.stringify(link) } } as IMethod,
    });
    rememberLink(ref.round, link, { decides: settings.decides, draftIds });
    return link;
  });
}

// ─── Beyond TwoBallotsApi: for the ballot and result screens ─────────────────

/**
 * What this device kept of each ballot it made for a round, with the draft
 * each number is for. Asks nobody: before the page has read the vote, the
 * answer comes from the first link this device noted.
 */
function keptBallots(round: string, agent: string): { kind: BallotKind; kept: MyBallot | null; draftIds: number[] }[] {
  const vote = votes.get(pageKey(round, agent));
  if (vote) return polls(vote).map((p) => ({ kind: p.poll.kind, kept: keptOf(p, agent), draftIds: vote.draftIds }));
  const link = firstLink(round);
  const noted = parseNoted(seenLinks()[round]);
  if (!link || !noted) return [];
  const unread = (poll: number): SecretBallotState => (
    { link: { contract: link.contract, server: link.server, agent: link.agent, poll }, subject: '', commitments: [], poll: null, ballots: [], readAt: 0 });
  return ([[noted.decides, link.deciding], [otherKind(noted.decides), link.comparison]] as const)
    .map(([kind, poll]) => ({ kind, kept: myBallot(unread(poll), agent), draftIds: noted.draftIds }));
}

/**
 * The ballots this device made that no box has taken, as choices by draft.
 * Send sends those same ballots, and refuses other choices: a page that was
 * reloaded after a failed Send needs them to offer "Send again". Asks nobody.
 * One handed in by hand at a box's page still shows until the vote is read:
 * only the ledger says that it arrived.
 */
export function unsentChoices(ref: RoundRef): Partial<TwoBallotChoices> {
  const agent = currentAgent();
  if (!agent) return {};
  return Object.assign({}, ...keptBallots(ref.round, agent).map(({ kind, kept, draftIds }) => (
    kept && kept.sentAt === 0 && !kept.recorded && !kept.used && kept.choices.length === draftIds.length ? choicesFrom(kind, kept.choices, draftIds) : {}
  ))) as Partial<TwoBallotChoices>;
}

/**
 * The sealed code of a ballot this device made, to hand in at a box's own
 * page, and that page: the box there passes the ballot on and cannot read it.
 * Null when there is no such ballot, it is on the ledger as last read, or it
 * is not sealed. Also answers for a ballot a box said it took. Asks nobody.
 */
export function pasteCode(ref: RoundRef, kind: BallotKind): PasteCode | null {
  const agent = currentAgent();
  const kept = agent ? keptBallots(ref.round, agent).find((k) => k.kind === kind)?.kept : null;
  return kept?.page && !kept.recorded && !kept.used ? { code: kept.code, page: kept.page } : null;
}

/** The box page a `pasteCode` is for, or null. Asks nobody. */
export const pastePage = (ref: RoundRef, kind: BallotKind): string | null => pasteCode(ref, kind)?.page ?? null;

/**
 * Whether a published record is about the ballot this device first saw for the
 * round. The round's `pilot_record` is the organizer's to write, and could
 * name a record of another vote: `false` then, and the screen must not call it
 * this round's result. `null` when this device never saw the round's ballot.
 * Asks nobody.
 */
export function recordMatchesBallot(ref: RoundRef, record: Pick<PublicRecord, 'ballot'>): boolean | null {
  const first = firstLink(ref.round);
  return first ? sameLink(first, record.ballot) : null;
}

// ─── Unsigned, for the public page ──────────────────────────────────────────
// No session and no community: the record says where the two polls are, and
// everything else is checked and counted in the visitor's browser.

async function publicPair(link: BallotLink, decides?: BallotKind): Promise<Pair> {
  const parsed = parseLink(link);
  if (!parsed) throw pilotError('bad-ballot-link', 'this is not a round\'s ballot link');
  const deciding = decides ?? (await readPoll(parsed, 1))?.poll.kind;
  if (!deciding) throw pilotError('bad-ballot-link', 'the ballot does not hold two polls this app can read');
  const pair = await readPair(parsed, { decides: deciding });
  if (typeof pair === 'string') throw pilotError('bad-ballot-link', `this ballot cannot be used: ${pair}`);
  return pair;
}

/** The round's result, with every ballot opened and counted in this browser. Fails until the ballots can be opened. */
export function publicCount(link: BallotLink, decides: BallotKind): Promise<RoundResult> {
  return codedVote(async () => {
    const pair = await publicPair(link, decides);
    const [deciding, comparison] = await Promise.all(polls(pair).map((p) => countHere(p.state)));
    return roundResult(decides, pair.draftIds, deciding, comparison, pair.deciding.state.commitments.length)!;
  });
}

/** This browser's own recount of both polls against the ledger's totals, proofs included. */
export async function publicRecount(link: BallotLink): Promise<RecountVerdict> {
  try {
    return await recountPair(await publicPair(link));
  } catch (err) {
    return { state: 'unavailable', detail: messageOf(err) };
  }
}

/** The deciding poll's labels, in ballot order. */
export function publicLabels(link: BallotLink): Promise<string[]> {
  return codedVote(async () => {
    const parsed = parseLink(link);
    const deciding = parsed && (await readPoll(parsed, parsed.deciding));
    if (!deciding) throw pilotError('bad-ballot-link', 'the ballot does not hold a poll this app can read');
    return deciding.poll.labels;
  });
}
