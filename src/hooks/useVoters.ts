// Who may vote in an issue's vote (council plan, December 2026, decision 1), for
// every screen that asks: the ballot's gate, the counts, turnout, the tally, the
// secret roll and each device's check of it, and who may back the mandate. The
// rules are in services/pathway/voters.ts; this hook gives them the reads the
// page already makes: the issue's snapshot, the community's members and trust.
//
// - Before the Vote it answers for a vote started now; from the Vote on it
//   follows the vote's own plan, whatever the community says.
// - Nothing here depends on what the reader did, and nothing is asked of the
//   issue's host beyond the shared snapshot: members and the community's kind
//   come from the reader's own copy of the community.
// - What could not be read is 'unknown', never a guess at either rule.
// - The demo layer keeps its communities' own rule for the Vote.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import type { RootState } from '../store';
import { fetchCommunityMembers } from '../store/slices/communitiesSlice';
import { useContractSync } from '../components/collaboration/flows/shared/useContractSync';
import { communityAccess } from '../services/contracts/glokiEngageCommunity';
import { isDemoDataMode } from '../services/dataMode';
import { canParticipate, type PipelineStage, type StageRule } from '../services/trustModel';
import { votePlanFor } from '../services/pathway/plan';
import { isAmong, votersOf, whoAtStart, whoOf, type VoteWho } from '../services/pathway/voters';
import { useCommunityTrust } from './useCommunityTrust';
import { useIssueSnapshot } from './useIssueSnapshot';

const VOTE: PipelineStage = 'vote';

// ─── The community's member list ────────────────────────────────────────────

/** Reads on their way, by community: screens that ask at once share one. */
const reading = new Map<string, Promise<void>>();

export interface MemberList {
  /** The members in the community's own order; null until read. */
  members: string[] | null;
  /**
   * 'ready': the list is here, with at least the `needed` members; 'unread': it could not be read,
   * or this device's copy of the community is behind and holds fewer.
   */
  state: 'loading' | 'ready' | 'unread';
  /** Reads the list again; resolves when that read has ended, whatever it found. */
  reload: () => Promise<void>;
}

/**
 * The community's member list from the store, read once when nobody has. `needed`: a members vote's
 * `listed`. A shorter list is read again once, and then on the community's own events, until it
 * holds everyone.
 */
export function useMemberList(communityId: string | undefined, needed = 0): MemberList {
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const stored = useAppSelector((s) => (communityId ? s.communities.communityMembers[communityId] : undefined));
  const loading = useAppSelector((s) => (communityId ? s.communities.membersLoading[communityId] : undefined));
  const members = Array.isArray(stored) ? stored : null;

  const reload = useCallback((): Promise<void> => {
    if (!communityId || !serverUrl || !publicKey) return Promise.resolve();
    const key = [serverUrl, publicKey, communityId].join(' ');
    const shared = reading.get(key);
    if (shared) return shared;
    const read = Promise.resolve(dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId })))
      .then(() => undefined, () => undefined)
      .finally(() => reading.delete(key));
    reading.set(key, read);
    return read;
  }, [dispatch, communityId, serverUrl, publicKey]);

  // Nobody has read it and nobody is reading it: read it once from here.
  const missing = members === null;
  useEffect(() => {
    if (!missing || !communityId) return;
    dispatch((_: unknown, getState: () => RootState) => {
      const { communityMembers, membersLoading } = getState().communities;
      if (!Array.isArray(communityMembers[communityId]) && !membersLoading[communityId]) void reload();
    });
  }, [missing, communityId, dispatch, reload]);

  const short = members !== null && members.length < needed;
  const shortKey = short ? `${communityId} ${needed}` : '';
  const [triedShort, setTriedShort] = useState('');
  useEffect(() => {
    if (!shortKey) return undefined;
    let cancelled = false;
    void reload().then(() => { if (!cancelled) setTriedShort(shortKey); });
    return () => { cancelled = true; };
  }, [shortKey, reload]);
  useContractSync(short ? communityId : null, () => void reload());

  // Once a read has failed, "could not be read" stands until a read succeeds: going back to 'loading'
  // while it is tried again would take down the box, and with it a sheet the person has open.
  const [failedFor, setFailedFor] = useState('');
  if (missing && communityId && loading === false && failedFor !== communityId) setFailedFor(communityId);
  const unread = missing ? loading === false || (!!communityId && failedFor === communityId) : short && triedShort === shortKey;
  return { members, state: unread ? 'unread' : missing || short ? 'loading' : 'ready', reload };
}

// ─── The community's kind ───────────────────────────────────────────────────

/**
 * Whether a community is for its members only: 'loading', the answer, or 'failed' when it could
 * not be read. A failed read is never an answer here (useMembersOnly, for sharing, takes it as
 * "members only"): it would change who may vote. Nothing is asked without an id.
 */
export function useCommunityKind(communityId: string | undefined): { kind: boolean | 'loading' | 'failed'; retry: () => void } {
  const [turn, setTurn] = useState(0);
  const [found, setFound] = useState<{ id: string; kind: boolean | 'failed' } | null>(null);
  useEffect(() => {
    if (!communityId) return undefined;
    let cancelled = false;
    communityAccess(communityId).then(
      ({ membersOnly }) => { if (!cancelled) setFound({ id: communityId, kind: membersOnly }); },
      (err: unknown) => {
        console.error('[Voters] the kind of the community could not be read:', err);
        if (!cancelled) setFound({ id: communityId, kind: 'failed' });
      },
    );
    return () => { cancelled = true; };
  }, [communityId, turn]);
  const retry = useCallback(() => setTurn((n) => n + 1), []);
  // While it is tried again the last answer stands (see useMemberList).
  return { kind: communityId && found?.id === communityId ? found.kind : 'loading', retry };
}

/** The rule the vote of an issue started now would get; null while it is not known. */
export function useVoteRuleNow(communityId: string): StageRule | null {
  const demo = isDemoDataMode();
  const { ruleFor, isReady } = useCommunityTrust(communityId);
  const { kind } = useCommunityKind(demo ? undefined : communityId);
  const [now] = useState(() => new Date().toISOString());
  const who = whoAtStart({ demo, membersOnly: typeof kind === 'boolean' ? kind : null, issueCreatedAt: now });
  if (who === null || !isReady) return null;
  return who === 'members' ? 'members' : ruleFor(VOTE);
}

// ─── The voters ─────────────────────────────────────────────────────────────

export interface Voters {
  /**
   * 'ready': the rule is known, and in a members vote its list too. In a vote of verified members
   * `ids` can still be null then: other people's answers are on their way.
   * 'unknown': the plan is unreadable, or the list or the community's kind could not be read.
   */
  status: 'loading' | 'ready' | 'unknown';
  /** What could not be read, when `status` is 'unknown'. */
  missing: 'plan' | 'kind' | 'list' | null;
  /** 'verified' until known. */
  who: VoteWho;
  /** The rule in the words of a stage's rule: a demo community may open its votes to anyone. */
  rule: StageRule;
  /** The people who may vote, or null while not known. */
  ids: string[] | null;
  /** False until ready. */
  mayVote: (agent: string) => boolean;
  /** A members vote that has started: the reader is a member, and not on its list. */
  joinedLate: boolean;
  /** A members vote that has started: how many members there were. */
  listed: number | null;
  /** A members vote that has started: how many of them had joined in the 7 days before; null when not recorded. */
  recent: number | null;
  /** Reads again what could not be read ("Try again"). */
  retry: () => Promise<void>;
}

/**
 * Who may vote in an issue's vote. Leave `communityId` out for a reader who is not in the
 * community (their node holds nothing of it).
 *
 * `want` says how much is asked, so that no screen asks more than it shows:
 * - 'people': who they are, so every member's trust in a vote of verified members;
 * - 'rule': the rule alone; `ids` is then null in a vote of verified members;
 * - 'started': as 'rule', and before the Vote nothing at all (a card's line).
 */
export function useVoters(
  issueId: string | undefined,
  communityId: string | undefined,
  { want = 'people' }: { want?: 'people' | 'rule' | 'started' } = {},
): Voters {
  const demo = isDemoDataMode();
  const me = useAppSelector((s) => s.user.publicKey);
  const { ruleFor, trustOf, trustKnown, isMember, isReady } = useCommunityTrust(communityId);
  const { loadState, liveStage, properties, propertiesKnown, details, refresh } = useIssueSnapshot(issueId ?? '');

  const read = !!issueId && loadState === 'ready';
  const started = read && (liveStage === 'vote' || liveStage === 'mandate');
  const { kind, retry: retryKind } = useCommunityKind(demo || want === 'started' || !read || started ? undefined : communityId);

  // The rule: from the plan once the vote has started, else what a vote started now would get.
  const createdAt = details?.createdAt ?? null;
  const plan = useMemo(() => (started && propertiesKnown ? votePlanFor(properties, liveStage) : null), [started, propertiesKnown, properties, liveStage]);
  const { who, missing: unread } = useMemo((): { who: VoteWho | null; missing: 'plan' | 'kind' | null } => {
    // Nothing to say: no issue, or a reader who is not in the community.
    if (!issueId || !communityId) return { who: null, missing: null };
    if (demo) return { who: 'verified', missing: null };
    if (loadState === 'error' || (started && !propertiesKnown)) return { who: null, missing: 'plan' };
    if (plan) {
      const planned = whoOf(plan);
      return { who: planned, missing: planned ? null : 'plan' };
    }
    if (!read || kind === 'loading') return { who: null, missing: null };
    if (kind === 'failed') return { who: null, missing: 'kind' };
    return { who: whoAtStart({ demo, membersOnly: kind, issueCreatedAt: createdAt }), missing: null };
  }, [issueId, communityId, demo, loadState, started, propertiesKnown, plan, read, kind, createdAt]);

  const frozen = plan?.kind === 'plan' && plan.plan.v === 2 ? plan.plan : null;
  const listed = who === 'members' && started ? (frozen?.listed ?? null) : null;
  const { members, state: list, reload } = useMemberList(communityId, listed ?? 0);
  const rule: StageRule = who === 'members' ? 'members' : ruleFor(VOTE);

  // Before the Vote the list is every member now: `listed` then counts them all.
  const inList = who === 'members' ? (started ? listed : (members?.length ?? null)) : null;
  const ids = useMemo(() => {
    if (!who || (who === 'verified' && (want !== 'people' || !isReady))) return null;
    return votersOf({
      who,
      listed: inList,
      members,
      isVerified: (m) => canParticipate(rule, trustOf(m), true),
      trustKnown,
    });
  }, [who, want, isReady, inList, members, rule, trustOf, trustKnown]);

  const listMissing = who === 'members' && !ids && list === 'unread';
  const missing: Voters['missing'] = unread ?? (listMissing ? 'list' : null);
  const settled = who === 'members' ? ids !== null : who === 'verified' && isReady;
  const status: Voters['status'] = missing ? 'unknown' : settled ? 'ready' : 'loading';

  const ready = status === 'ready';
  const mayVote = useCallback(
    (agent: string) => ready && (who === 'members' ? isAmong(ids, agent) : canParticipate(rule, trustOf(agent), isMember(agent))),
    [ready, who, ids, rule, trustOf, isMember],
  );
  const joinedLate = ready && who === 'members' && started && isAmong(members, me) && !isAmong(ids, me);

  const retry = useCallback(async () => {
    if (missing === 'plan') await refresh();
    else if (missing === 'kind') retryKind();
    else await reload();
  }, [missing, refresh, retryKind, reload]);

  return {
    status,
    missing,
    who: who ?? 'verified',
    rule,
    ids,
    mayVote,
    joinedLate,
    listed,
    recent: listed === null ? null : (frozen?.recent ?? null),
    retry,
  };
}
