// The issue box's input (PLAN.md 5.2 W1-B): the issue snapshot, the
// community's members, trust and names, and a few counts read here, turned
// into the ProgressInput that progress() and moveEffects() read. No words are
// made here: every sentence comes from services/pathway.
//
// A secret vote's numbers (who voted, the voter list, the poll's closing time,
// whether it is counted) are never read here. The page passes them in
// (`BoxFacts`) from the ballot's own reading (useSecretVote), which keeps its
// own rhythm: nothing is read because of what a device did with a ballot.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../../../i18n';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import {
  fetchCommunityActiveMembers,
  fetchCommunityMembers,
  fetchCommunityProperties,
} from '../../../store/slices/communitiesSlice';
import { isDemoDataMode } from '../../../services/dataMode';
import { SECRET_BALLOT_PROPERTY, issueBallotLink, secretVoteAvailable } from '../../../services/contracts/secretBallot';
import { secretVoteOffered } from '../../../services/secretVote';
import { canParticipate } from '../../../services/trustModel';
import { voteRules } from '../../../services/pathway/decisions';
import { eitherOf, pathwayFormat, shortFormat, type PathwayFormat } from '../../../services/pathway/progressMessages';
import { TIMETABLE_PROPERTY, othersSeconding, parseTimetable, pathStage, shortSecondsNeeded, type Timetable } from '../../../services/pathway/shortPath';
import { ballotsOf, ruleBallot, votersAmong, type Allocations } from '../../../services/pathway/ballotRule';
import {
  STAGE_LOG_PROPERTY,
  closingTime,
  lastChange,
  parseStageLog,
  plannedSecret,
  plannedUntil,
  votePlanFor,
  type VotePlanRead,
} from '../../../services/pathway/plan';
import { onVoteClock, voteNow } from '../../../services/pathway/voteClock';
import { useContractSync } from '../../collaboration/flows/shared/useContractSync';
import { useIssueSnapshot, type LiveIssueSnapshot } from '../../../hooks/useIssueSnapshot';
import { useIssueMoverDetail } from '../../../hooks/useIssueMovers';
import { useCommunityTrust, type CommunityTrust } from '../../../hooks/useCommunityTrust';
import { useVoters, type Voters } from '../../../hooks/useVoters';
import { useVerificationRegistry } from '../../../hooks/useVerificationRegistry';
import { useOrganization } from '../../../hooks/useOrganization';
import { displayNameFor, publicNameFor } from '../../../utils/displayName';
import type { Person, ProgressInput, StageLogEntry, Step } from '../../../types/pathway';
import {
  hasVoted,
  heartsOf,
  leadersOf,
  readCauses,
  readMySecond,
  readOpenVote,
  readSeconds,
  readSolutions,
  type CausesRead,
  type OpenVoteRead,
  type SolutionsRead,
} from './reads';
import { useIssueLink, useMembersOnly } from './shareBasics';

/**
 * What the page knows better than the box, passed in. Each field is optional:
 * leave it out and the box reads it itself, except a secret vote's numbers,
 * which the box never reads (pass them from useSecretVote).
 */
export interface BoxFacts {
  /**
   * The page's own answer on membership: true, false (not a member: the box shows "To take
   * part, join {community}." and reads nothing of the community), null while the page reads it
   * (the box waits). Leave it out (a card) and the box judges from the member list.
   */
  member?: boolean | null;
  /** The community's name as the page knows it (for a non-member, from its public copy). */
  communityName?: string;
  /** The reader's answer to the problem, when the page has a newer one (just answered). */
  seconded?: 'up' | 'down' | null;
  /** Secret vote: this device's ballot is in, or every box took it and none is away now (its own receipts). */
  voted?: boolean;
  /** Secret vote: this device made a ballot that is not in yet (not handed in, or waiting for a box that is away). */
  ballotWaiting?: boolean;
  /** Secret vote: ballots so far. */
  voters?: number | null;
  /** Secret vote: people on the voter list. */
  roll?: number | null;
  /** Secret vote: the poll's closing time (ISO). */
  closesAt?: string | null;
  /** Secret vote: when its ballots can be opened (ISO; the poll's time, as QVFlow says "Results after"). */
  resultsAt?: string | null;
  /** Secret vote: the votes are counted. */
  counted?: boolean;
  /** No one can vote any more. */
  closed?: boolean;
  /** Secret vote: the reader is on its voter list (false: they are not). */
  onList?: boolean;
  /** Secret vote at the Mandate: how it ended. */
  outcome?: 'winner' | 'tied' | 'empty' | null;
  /** Secret vote at the Mandate: its ballots are still being opened. */
  counting?: boolean;
  /** At the Mandate: the reader agrees with the result, and has an open pledge (null: not read), as its section read them. */
  agreed?: boolean;
  pledged?: boolean | null;
}

export interface UseProgressInputOptions {
  facts?: BoxFacts;
  /**
   * For a card's one line: reads at most the reader's own answer (Problem) or
   * an open vote's ballots (Vote), never the causes or solutions.
   */
  light?: boolean;
}

/** What was read here for the step shown. `undefined`: not read for this step. */
interface Counts {
  key: string;
  mySecond?: 'up' | 'down' | null;
  /** A short issue's Problem: everyone's answer, by id; null when it could not be read. */
  seconds?: Record<string, 'up' | 'down'> | null;
  causes?: CausesRead | null;
  solutions?: SolutionsRead | null;
  vote?: OpenVoteRead | null;
}

export interface NowNextState {
  issueId: string;
  communityId: string;
  /**
   * 'ready' once the issue, its roles, the members and the reader's trust are known; 'error' when
   * the issue or its properties could not be read: "Try again" reads it again.
   */
  status: 'loading' | 'ready' | 'error';
  /** For progress() and moveEffects(); null until ready. */
  input: ProgressInput | null;
  format: PathwayFormat;
  snapshot: LiveIssueSnapshot;
  /** The step the box shows: the snapshot's shown stage; a short issue's `discussion` is 'proposals'. */
  stage: Step;
  /** The contract's own stage behind `stage`: for a move, and for comparing with a fresh read. */
  contractStage: Step;
  /** The dates of an issue on the short pathway; null for a five-step issue. */
  short: Timetable | null;
  /** The vote plan that counts (Vote, Mandate). */
  votePlan: VotePlanRead;
  /** The vote is secret (its link, or a plan that says so). */
  secret: boolean;
  log: StageLogEntry[];
  /** The community's members (ids), [] until read. */
  members: string[];
  communityName: string;
  /** null until known; treat unknown as members-only when sharing. */
  membersOnly: boolean | null;
  /** The issue's title as its starter wrote it. */
  title: string;
  /** The issue page's address, to share. */
  link: string;
  isStarter: boolean;
  starterId: string;
  /** The starter's first name, '' when they have no public name. */
  starterFirst: string;
  /** A name for any id, never the id itself ("A member"). */
  nameOf: (id: string) => string;
  /** The open vote's ballots as last read; null for a secret vote or before. */
  allocations: Allocations | null;
  /** The solutions and backings as last read (Solutions). */
  solutions: SolutionsRead | null;
  /** Who may vote: the vote's rule and its list (hooks/useVoters.ts). */
  voters: Voters;
  /** Members who may vote, once every answer is in. */
  canVoteIds: string[] | null;
  /** Members who are not verified, once every answer is in. */
  unverified: number | null;
  trust: CommunityTrust;
  /** Reads the issue and the box's counts again now; resolves when shown. */
  reread: () => Promise<void>;
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
const TICK_MS = 30_000;
/** How many movers a short issue names before "and 1 other". */
const NAMED = 3;

/** Names, dates and quotes in the reader's language (one per locale). */
function usePathwayFormat(short: boolean): PathwayFormat {
  const { locale, t } = useI18n();
  const format = useMemo(() => pathwayFormat(locale, (s) => t(`stage.${s}`)), [locale, t]);
  return useMemo(() => (short ? shortFormat(format, t) : format), [short, format, t]);
}

/** The time now (the corrected clock, services/pathway/voteClock.ts), renewed every 30 s, so a closing time that passes shows. */
function useNow(): string {
  const [now, setNow] = useState(() => new Date(voteNow()).toISOString());
  useEffect(() => {
    const look = () => setNow(new Date(voteNow()).toISOString());
    const id = setInterval(look, TICK_MS);
    const stop = onVoteClock(look);
    return () => {
      clearInterval(id);
      stop();
    };
  }, []);
  return now;
}

async function readCounts(
  serverUrl: string,
  publicKey: string,
  issueId: string,
  stage: Step,
  secret: boolean,
  light: boolean,
  short: boolean,
): Promise<Omit<Counts, 'key'>> {
  const quiet = <T,>(p: Promise<T>): Promise<T | null> =>
    p.catch((err: unknown) => {
      console.error('[NowNext] read failed:', err);
      return null;
    });
  switch (stage) {
    case 'problem':
      return short
        ? { seconds: await quiet(readSeconds(serverUrl, publicKey, issueId)) }
        : { mySecond: await quiet(readMySecond(serverUrl, publicKey, issueId)) };
    case 'discussion':
      return light ? {} : { causes: await quiet(readCauses(serverUrl, publicKey, issueId)) };
    case 'proposals': {
      if (light) return {};
      const [causes, solutions] = await Promise.all([
        quiet(readCauses(serverUrl, publicKey, issueId)),
        quiet(readSolutions(serverUrl, publicKey, issueId)),
      ]);
      return { causes, solutions };
    }
    default:
      // An open vote's ballots; a secret vote's are the page's to pass.
      return secret || (light && stage === 'mandate') ? {} : { vote: await quiet(readOpenVote(serverUrl, publicKey, issueId)) };
  }
}

/**
 * The box's input for one reader at the step the page shows, kept fresh: read
 * again on the issue's events (and their catch-ups) on real pages, and on each
 * snapshot read in demo (the page calls `snapshot.refresh()` after its writes).
 */
export function useProgressInput(issueId: string, communityId: string, { facts = {}, light = false }: UseProgressInputOptions = {}): NowNextState {
  const dispatch = useAppDispatch();
  const { locale, t, tn } = useI18n();
  const now = useNow();
  const demo = isDemoDataMode();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const membersRaw = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const membersLoading = useAppSelector((s) => !!s.communities.membersLoading[communityId]);
  const activeCount = useAppSelector((s) => s.communities.communityActiveMembers[communityId]);
  const storedName = useAppSelector((s) => String(s.communities.communityProperties[communityId]?.name ?? ''));
  const communityName = storedName || facts.communityName || '';
  const hasCommunityProps = useAppSelector((s) => !!s.communities.communityProperties[communityId]);

  const snapshot = useIssueSnapshot(issueId);
  const movers = useIssueMoverDetail(issueId);
  const trust = useCommunityTrust(communityId);
  const registry = useVerificationRegistry();
  const { isOrganization } = useOrganization();

  // The page's answer on membership, when it gives one. A non-member's node holds nothing of
  // the community: nothing of it is read for them (the reads would fail).
  const pageMember = facts.member;
  const outsider = pageMember === false;

  // The community: its members, how many are active (the Problem's count), its name. The member
  // list counts as known only once a read of it has ended (before the first read runs, "not
  // loading" says nothing): this screen's own read, or one seen on its way (another screen's).
  // "Try again" asks for it again after a failed read (`membersTurn`).
  const [membersTurn, setMembersTurn] = useState(0);
  const [membersTried, setMembersTried] = useState('');
  const askKey = serverUrl && publicKey && communityId ? `${serverUrl} ${publicKey} ${communityId} ${membersTurn}` : '';
  const [sawMembersRead, setSawMembersRead] = useState('');
  if (membersLoading && askKey && sawMembersRead !== askKey) setSawMembersRead(askKey);
  const asked = useRef('');
  useEffect(() => {
    if (!askKey || !serverUrl || !publicKey || outsider || asked.current === askKey) return;
    asked.current = askKey;
    const args = { serverUrl, publicKey, contractId: communityId };
    // A read on its way (another screen's) is not asked again: its end is seen above.
    if (!Array.isArray(membersRaw) && !membersLoading) {
      void dispatch(fetchCommunityMembers(args)).then(() => setMembersTried(askKey));
    }
    if (activeCount === undefined) void dispatch(fetchCommunityActiveMembers(args));
    if (!hasCommunityProps) void dispatch(fetchCommunityProperties(args));
  }, [askKey, serverUrl, publicKey, communityId, outsider, membersRaw, membersLoading, activeCount, hasCommunityProps, dispatch]);

  // Whether a share message may name the issue: never for a members-only community, or when unknown.
  const membersOnly = useMembersOnly(communityId, !light);
  const link = useIssueLink(issueId, communityId);

  const ready = snapshot.loadState === 'ready';
  const properties = snapshot.properties;
  // The properties say whether the issue has three steps or five: until they are in, the box shows neither.
  const storedTimetable = properties[TIMETABLE_PROPERTY];
  const timetable = useMemo(() => parseTimetable(storedTimetable), [storedTimetable]);
  const short = timetable !== null;
  const format = usePathwayFormat(short);
  const stage: Step = pathStage(snapshot.shownStage, short);
  // Solutions of a short issue are two stages of the contract: the live one says whether they are open for good.
  const contractStage: Step = pathStage(snapshot.liveStage, short) === stage ? snapshot.liveStage : snapshot.shownStage;
  // A stale plan (written for a move that failed) stops counting a day after it was written.
  const nowMs = Date.parse(now);
  const votePlan = useMemo(() => votePlanFor(properties, stage, nowMs), [properties, stage, nowMs]);
  const plan = votePlan.kind === 'plan' ? votePlan.plan : null;
  const atVote = stage === 'vote' || stage === 'mandate';
  const ballotLink = demo ? 'open' : issueBallotLink(issueId, properties[SECRET_BALLOT_PROPERTY], secretVoteAvailable());
  const secret = atVote && (ballotLink !== 'open' || plannedSecret(properties, nowMs));
  const log = useMemo(() => parseStageLog(properties[STAGE_LOG_PROPERTY]), [properties]);
  // Properties never read say nothing about a timetable, a plan or a secret ballot: the box reads
  // no counts and shows no step until they are in (never five steps, or the old ballot, by mistake).
  const propertiesUnread = ready && !snapshot.propertiesKnown;

  // The counts for the step shown, read again on the issue's events.
  const [counts, setCounts] = useState<Counts | null>(null);
  const [bump, setBump] = useState(0);
  // A card's line (`light`) does not catch up on its own: the page it sits on does.
  useContractSync(demo ? null : issueId, () => setBump((n) => n + 1), { catchUp: !light });
  const countsKey = [issueId, stage, secret ? 'secret' : 'open', light ? 'light' : 'full', short ? 'short' : 'five'].join(' ');
  // Demo issues send no events: every read of the snapshot (the page's `refresh()` after its own
  // write, a new cause or solution included) reads the counts again.
  const trigger = demo ? snapshot : bump;
  const turn = useRef(0);

  const runReads = useCallback(async () => {
    if (!serverUrl || !publicKey || !ready || propertiesUnread) return;
    const mine = ++turn.current;
    const read = await readCounts(serverUrl, publicKey, issueId, stage, secret, light, short);
    if (mine === turn.current) setCounts({ key: countsKey, ...read });
  }, [serverUrl, publicKey, ready, propertiesUnread, issueId, stage, secret, light, short, countsKey]);

  useEffect(() => {
    void runReads();
  }, [runReads, trigger]);

  const shown = counts?.key === countsKey ? counts : null;
  const members = useMemo(() => (Array.isArray(membersRaw) ? membersRaw : []), [membersRaw]);
  // The read of the list ended without one (it failed).
  const membersFailed = !Array.isArray(membersRaw) && !membersLoading && askKey !== ''
    && (membersTried === askKey || sawMembersRead === askKey);
  const membersKnown = outsider || Array.isArray(membersRaw) || membersFailed;
  // Whether the reader is a member is known: from the page when it says, else from the list.
  const membershipKnown = pageMember !== undefined ? pageMember !== null || membersFailed : membersKnown;

  // The member list follows the community while the page is open: read again when the page opens on a
  // list read before, on the community's own events (someone joined) and when events may have been
  // lost. So someone who joined meanwhile counts, whatever they then do. It is the reader's own copy of
  // the community, read the same for every member and never because anyone seconded, backed or voted;
  // and not at all beside a secret ballot, which keeps its own rhythm.
  const followMembers = !light && !outsider && ready && !propertiesUnread && !secret && askKey !== '';
  const rereadMembers = useCallback(() => {
    if (serverUrl && publicKey) void dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
  }, [dispatch, serverUrl, publicKey, communityId]);
  const openedOn = useRef('');
  const openKey = followMembers ? `${issueId} ${communityId} ${publicKey}` : '';
  const listStored = Array.isArray(membersRaw);
  useEffect(() => {
    if (!openKey || openedOn.current === openKey) return;
    openedOn.current = openKey;
    // No list yet, or one on its way: the read above, or another screen's, brings today's.
    if (listStored && !membersLoading) rereadMembers();
  }, [openKey, listStored, membersLoading, rereadMembers]);
  useContractSync(followMembers && !demo ? communityId : null, rereadMembers, { catchUp: true });

  // Who may vote. Everyone's trust is asked from Solutions on only, and never for a card's line.
  const wantTrust = !light && (stage === 'proposals' || atVote);
  // The box asks for the rule from the first step on (the page asks for it too: no read is added). Asked
  // only at Solutions, the box would go back to "Loading" right after that move, and take down the row
  // that says it went through, with its "Try again" for a date or a record that was not saved.
  const voters = useVoters(issueId, outsider ? undefined : communityId, { want: wantTrust ? 'people' : light ? 'started' : 'rule' });
  const membersVote = voters.who === 'members';
  const retryVoters = voters.missing === 'kind' || voters.missing === 'list' ? voters.retry : null;

  const reread = useCallback(async () => {
    if (membersFailed) setMembersTurn((n) => n + 1);
    if (retryVoters) await retryVoters();
    await snapshot.refresh();
    await runReads();
  }, [membersFailed, retryVoters, snapshot, runReads]);

  const nameOf = useCallback(
    (id: string) => displayNameFor(profiles[id], id, { readerId: publicKey, locale }),
    [profiles, publicKey, locale],
  );

  const starterId = movers.roles?.author || snapshot.details?.author || '';
  const isStarter = !!publicKey && !!starterId && same(starterId, publicKey);
  const starterProfile = profiles[starterId];
  const starterName = publicNameFor(starterProfile);
  const starterFirst = (starterProfile?.firstName?.trim() || starterName.split(/\s+/)[0] || '').trim();

  // Who may vote, and who is not verified: only once every member's answer is in
  // (a count made while answers are missing would be wrong).
  const { trustOf, trustKnown, isReady: rulesReady } = trust;
  const everyoneKnown = wantTrust && rulesReady && members.length > 0 && members.every((m) => trustKnown(m));
  // A members vote's list needs nobody's trust; a vote of verified members, everyone's.
  const canVoteIds = membersVote || everyoneKnown ? voters.ids : null;
  const unverified = useMemo(
    () => (everyoneKnown ? members.filter((m) => !canParticipate('verified', trustOf(m), true)).length : null),
    [everyoneKnown, members, trustOf],
  );

  const voteRule: ProgressInput['voteRule'] = voters.rule === 'verified' ? 'verified' : 'members';
  // A verification read that failed ends the wait, as in StageGate: the reader then counts as not verified.
  const selfKnown = voteRule === 'members' || !publicKey || trustKnown(publicKey) || (!registry.status && !!registry.error);
  // From Solutions on the box says who can vote: it waits for the rule (a reader outside the community has none).
  const votersKnown = outsider || (stage !== 'proposals' && !atVote) || (light && !atVote) || voters.status !== 'loading';
  // The page waits for the member list to say whether the reader is a member, and it failed.
  const membershipFailed = pageMember === null && membersFailed;
  // A short issue's Problem says how many people agree and whether the reader does: it waits for the first answer.
  const secondsKnown = !short || stage !== 'problem' || shown !== null;
  const status: NowNextState['status'] = snapshot.loadState === 'error' || (propertiesUnread && snapshot.checkedAt !== null) || membershipFailed
    ? 'error'
    : ready && !propertiesUnread && secondsKnown && movers.loaded && membersKnown && membershipKnown && rulesReady && selfKnown && votersKnown
      ? 'ready'
      : 'loading';

  // Any one of the movers can open solutions or start the vote: "Amina or Tomás". Named as useIssueMovers does, never by an id.
  const roles = movers.roles;
  const moversOr = useMemo(() => {
    if (!short) return '';
    const ids = [starterId, ...(roles?.coAuthors ?? []).filter((id) => !same(id, starterId))].filter(Boolean);
    const names = [...new Set(ids)].map((id) => publicNameFor(profiles[id])
      || (publicKey && same(id, publicKey)
        ? t('pathway.shared.youInline', 'you')
        : same(id, starterId)
          ? t('pathway.shared.starterFallback', "the issue's author")
          : t('pathway.shared.coAuthorFallback', 'a co-author')));
    const others = names.length - NAMED;
    return others > 0
      ? tn('pathway.shared.andOthers', others, { one: '{names} and 1 other', other: '{names} and {n} others' }, { names: names.slice(0, NAMED).join(', ') })
      : eitherOf(names, locale);
  }, [short, starterId, roles, profiles, publicKey, locale, t, tn]);

  // On the demo the result has a rule of its own (a seeded community may open it), as in StageGate.
  const actRule = demo && stage === 'mandate' ? trust.ruleFor('mandate') : voteRule;
  const input = useMemo<ProgressInput | null>(() => {
    if (status !== 'ready') return null;
    const isMember = pageMember !== undefined ? pageMember === true : !!publicKey && members.some((m) => same(m, publicKey));
    const verified = trust.currentUserTrust === 'verified';
    // Never on a rule that could not be read.
    const blocked = actRule === 'verified' && !verified && voters.status !== 'unknown';
    let person: Person;
    if (isOrganization) person = 'organisation';
    // Without the page's answer (a card), an empty list says nothing: such a reader stays a member.
    else if (!isMember && !movers.isMover && (pageMember !== undefined || members.length > 0)) person = 'nonMember';
    else if (secret && stage === 'vote' && facts.onList === false && !blocked) person = 'notOnList';
    else if (blocked && (!isStarter || atVote)) person = 'unverified';
    else if (isStarter) person = 'author';
    else person = 'member';

    const all = members.length;
    const active = typeof activeCount === 'number' && activeCount > 0 ? activeCount : all;
    // A short issue: one name on the list is a community of one, which needs nobody else to agree. The
    // active count can be older than the list, so on its own it never makes a community that small.
    const counted = short && active <= 1 ? all : active;
    // Who agrees, the starter left out; the reader's own answer from the page when it has a newer one.
    let mySecond = facts.seconded !== undefined ? facts.seconded : (shown?.mySecond ?? null);
    let seconds = snapshot.tally?.up ?? 0;
    if (short && stage === 'problem') {
      const read = shown?.seconds ?? null;
      const mine = read && publicKey ? (Object.entries(read).find(([id]) => same(id, publicKey))?.[1] ?? null) : null;
      if (facts.seconded === undefined) mySecond = mine;
      if (read) {
        const votes = Object.fromEntries(Object.entries(read).filter(([id]) => !publicKey || !same(id, publicKey)));
        if (publicKey && mySecond) votes[publicKey] = mySecond;
        seconds = othersSeconding(votes, starterId, all > 0 ? members : null);
      } else {
        // Not read: the tally may hold the starter's own answer, so the count is never too high.
        seconds = Math.max(seconds - 1, 0);
      }
    }
    const rules = plan ? plan.rules : atVote ? voteRules('C') : voteRules();
    const solutions = shown?.solutions ?? null;
    const onBallot = rules.needsBacker && solutions && all > 0
      ? ruleBallot({ solutions: solutions.solutions, backings: solutions.backings, members }, rules).ballot.length
      : null;
    const allocations = shown?.vote?.allocations ?? null;

    let outcome: ProgressInput['vote']['outcome'] = null;
    if (stage === 'mandate') {
      if (secret) outcome = facts.outcome ?? null;
      // A members vote counts the ballots of its list alone: without the list there is no outcome to say.
      else if (allocations && !(membersVote && !canVoteIds)) {
        const counted = membersVote && canVoteIds ? ballotsOf(allocations, canVoteIds) : allocations;
        const cast = Object.keys(counted).length;
        const leaders = leadersOf(heartsOf(counted, plan?.ballot));
        outcome = cast === 0 || leaders.length === 0 ? 'empty' : leaders.length > 1 ? 'tied' : 'winner';
      }
    }
    const change = plan && !secret ? lastChange(plan) : null;

    return {
      stage,
      person,
      isMover: movers.isMover,
      movers: movers.names,
      firstMover: starterFirst,
      otherMovers: movers.others,
      me: {
        seconded: mySecond,
        voted: secret ? facts.voted === true : !!allocations && hasVoted(allocations, publicKey),
        ballotWaiting: secret && facts.ballotWaiting === true,
        vouches: trust.currentUserVouchCount,
        vouchesNeeded: registry.required,
        agreed: facts.agreed,
        pledged: facts.pledged,
      },
      counts: {
        members: stage === 'problem' ? counted : all,
        seconds,
        needed: short ? shortSecondsNeeded(counted) : Math.max(Math.ceil(active * 0.5), 1),
        causes: shown?.causes ? shown.causes.causes : null,
        // A solution merged into another is not one of its own any more: the board counts the same way.
        solutions: solutions ? solutions.solutions.filter((s) => !s.mergedInto).length : null,
        onBallot,
        // An open vote: only the ballots of the people who may vote (null until they are known).
        voters: secret ? (facts.voters ?? null) : allocations ? votersAmong(allocations, canVoteIds) : null,
        canVote: secret ? null : (canVoteIds?.length ?? null),
        roll: secret ? (facts.roll ?? null) : null,
      },
      vote: {
        mode: atVote ? (secret ? 'secret' : 'open') : null,
        listMade: ballotLink !== 'open',
        closesAt: secret ? (facts.closesAt ?? plan?.closesAt ?? null) : plan ? closingTime(plan) : null,
        resultsAt: secret ? (facts.resultsAt ?? null) : null,
        close: plan ? plan.rules.close : 'none',
        closed: stage === 'mandate' || facts.closed === true,
        counted: facts.counted === true,
        counting: secret && facts.counting === true,
        outcome,
        lastChange: change ? { ...change, by: nameOf(change.by) } : null,
      },
      // A short issue has one source of dates, its timetable: `stage_plan` is never read for it.
      plannedUntil: timetable
        ? (stage === 'problem' ? timetable.agreeBy : stage === 'proposals' ? timetable.solutionsUntil : null)
        : plannedUntil(properties, stage),
      rules,
      voteRule,
      joinedLate: voters.joinedLate,
      votersUnread: atVote && voters.missing === 'list',
      secretOffered: secretVoteOffered(),
      community: communityName,
      now,
      ...(timetable ? { short: { timetable, opening: contractStage === 'discussion', moversOr, starter: starterName } } : {}),
    };
  }, [
    status, actRule, pageMember, publicKey, members, trust.currentUserTrust, trust.currentUserVouchCount, voteRule, isOrganization, movers,
    secret, ballotLink, stage, facts.onList, facts.seconded, facts.voted, facts.ballotWaiting, facts.voters, facts.roll, facts.closesAt, facts.resultsAt, facts.closed,
    facts.counted, facts.counting, facts.outcome, facts.agreed, facts.pledged, isStarter, atVote, activeCount, plan, shown, starterFirst, registry.required,
    snapshot.tally, canVoteIds, voters, membersVote, nameOf, properties, communityName, now,
    short, timetable, contractStage, moversOr, starterName, starterId,
  ]);

  return {
    issueId,
    communityId,
    status,
    input,
    format,
    snapshot,
    stage,
    contractStage,
    short: timetable,
    votePlan,
    secret,
    log,
    members,
    communityName,
    membersOnly,
    title: snapshot.details?.title ?? '',
    link,
    isStarter,
    starterId,
    starterFirst,
    nameOf,
    allocations: shown?.vote?.allocations ?? null,
    solutions: shown?.solutions ?? null,
    voters,
    canVoteIds,
    unverified,
    trust,
    reread,
  };
}
