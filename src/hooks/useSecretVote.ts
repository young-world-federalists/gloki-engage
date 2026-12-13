import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoadWhenReady } from './useLoadWhenReady';
import { useCommunityTrust } from './useCommunityTrust';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchCommunityMembers } from '../store/slices/communitiesSlice';
import { canParticipate } from '../services/trustModel';
import { isDemoDataMode } from '../services/dataMode';
import { secretVoteLinkOf, secretVoteOffered } from '../services/secretVote';
import {
  MIN_VOTERS,
  enrolmentOf,
  issuePoll,
  myBallot,
  papersAreOut,
  readSecretBallot,
  rememberIssueBallot,
  resultsAreOut,
  votingIsOpen,
  wentUncounted,
  type BallotLink,
  type Enrolment,
  type MyBallot,
  type SecretBallotState,
  type SecretPoll,
} from '../services/contracts/secretBallot';

/** `open`: ballots are taken. `closed`: no more ballots, the result not out yet. `results`: the result is out. */
type SecretVotePhase = 'open' | 'closed' | 'results';

export interface SecretVoteView {
  link: BallotLink;
  state: SecretBallotState;
  poll: SecretPoll;
  phase: SecretVotePhase;
  /** Where the signed-in member stands on the roll. */
  enrolment: Enrolment;
  /** The ballot this device made for the poll, if any. */
  mine: MyBallot | null;
  /**
   * How many holders of a ballot paper this device knows as members of the
   * community who may vote: the crowd a ballot hides in, counted here and not
   * taken from the organizer. Null until the community's members are known.
   */
  peers: number | null;
  /** How many of them it takes before this device makes a ballot. */
  peersNeeded: number;
  /** Whether ballot papers are still given out: until voting opens. */
  papersOut: boolean;
  /** Whether voting has opened: the list of ballot papers is final, and ballots are made for it. */
  votingOpen: boolean;
  /** When this was read, in seconds. */
  readAt: number;
}

/** Whether the member can make a ballot now. */
export const canCastSecretVote = (view: SecretVoteView): boolean =>
  view.phase === 'open' && view.votingOpen && !view.mine && view.enrolment === 'here' && view.poll.safe &&
  view.peers !== null && view.peers >= view.peersNeeded;

export interface SecretVote {
  /**
   * `off`: the issue votes in the open. `loading`: not known yet. `on`: it
   * votes in secret, and `view` shows how. `error`: its ballot could not be
   * reached. `unusable`: it says it votes in secret, and this app cannot use
   * the ballot it points to. Only `off` leaves room for an open vote.
   */
  status: 'off' | 'loading' | 'on' | 'error' | 'unusable';
  /** Whether a secret vote could be set up here: the build knows ballot boxes and the page shows real data. */
  offered: boolean;
  view: SecretVoteView | null;
  /** Reads everything again from the ballot's node. */
  refresh: () => Promise<void>;
  /**
   * Looks again at what this device itself holds (its ballot, its ballot
   * key), without asking any node. Used right after a ballot is handed in: a
   * request to the ballot's node at that moment would stand next to the
   * ballot's arrival there.
   */
  reread: () => Promise<void>;
}

const REFRESH_MS = 15_000;

const phaseOf = (poll: SecretPoll): SecretVotePhase =>
  Date.now() / 1000 < poll.closesAt ? 'open' : resultsAreOut(poll) ? 'results' : 'closed';

interface Reading {
  /** The issue this was read for: a reading never stands in for another issue's. */
  issue: string;
  link: BallotLink;
  state: SecretBallotState;
  poll: SecretPoll;
  phase: SecretVotePhase;
  enrolment: Enrolment;
  mine: MyBallot | null;
  readAt: number;
}

/**
 * An issue's secret vote, as the Vote stage shows it to the signed-in member.
 * Reads again every few seconds while the vote runs or is being counted: the
 * ballot lives on its organizer's node, which sends this page no events.
 * Those readings are the same for every member and keep their own rhythm,
 * whatever the member does (README, "What the organizer's node sees").
 */
export function useSecretVote(initiativeId: string | undefined, communityId?: string): SecretVote {
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => (communityId ? s.communities.communityMembers[communityId] : undefined));
  const { ruleFor, trustOf, isReady } = useCommunityTrust(communityId);
  const offered = secretVoteOffered();
  // Any real page looks for the link, in a build without ballot boxes too: an issue that votes in secret must say so everywhere.
  // Without a signed-in member or an issue there is nothing to read.
  const active = !isDemoDataMode() && !!serverUrl && !!publicKey && !!initiativeId;
  // What was last read, and for which issue. When the page moves to another
  // issue, the earlier issue's vote is not shown, or voted in, while the new one loads.
  const [shown, setShown] = useState<{ issue: string; status: SecretVote['status']; reading: Reading | null } | null>(null);
  const latest = useRef<Reading | null>(null);
  const turn = useRef(0);
  const current = shown && shown.issue === initiativeId ? shown : null;
  const status: SecretVote['status'] = current?.status ?? 'loading';
  const reading = current?.reading ?? null;

  const show = useCallback((issue: string, next: Reading | null, nextStatus: SecretVote['status']) => {
    latest.current = next;
    setShown({ issue, status: nextStatus, reading: next });
  }, []);

  const refresh = useCallback(async () => {
    if (!active || !serverUrl || !publicKey || !initiativeId) return;
    const mine = ++turn.current;
    try {
      // An issue's link to its ballot does not change once this device has seen it: it is read once, not at every look.
      const known = latest.current?.issue === initiativeId ? latest.current.link : null;
      const link = known ?? (await secretVoteLinkOf(serverUrl, publicKey, initiativeId));
      if (typeof link === 'string') {
        if (mine === turn.current) show(initiativeId, null, link === 'open' ? 'off' : 'unusable');
        return;
      }
      const state = await readSecretBallot(link, true);
      const poll = issuePoll(state, initiativeId);
      const enrolment = poll ? await enrolmentOf(state, publicKey) : null;
      // A slower, earlier reading must not replace a later one.
      if (mine !== turn.current) return;
      if (!poll || !enrolment) {
        show(initiativeId, null, 'unusable');
        return;
      }
      rememberIssueBallot(initiativeId, link);
      show(initiativeId, { issue: initiativeId, link, state, poll, phase: phaseOf(poll), enrolment, mine: myBallot(state, publicKey), readAt: Date.now() / 1000 }, 'on');
    } catch (err) {
      console.error('Failed to read the secret vote:', err);
      // A reading that fails once the vote is on screen keeps what is shown.
      if (mine === turn.current) setShown((s) => (s && s.issue === initiativeId && s.status === 'on' ? s : { issue: initiativeId, status: 'error', reading: null }));
    }
  }, [active, serverUrl, publicKey, initiativeId, show]);

  const reread = useCallback(async () => {
    const last = latest.current;
    if (!last || !publicKey) return;
    const enrolment = await enrolmentOf(last.state, publicKey);
    if (latest.current !== last) return;
    show(last.issue, { ...last, phase: phaseOf(last.poll), enrolment, mine: myBallot(last.state, publicKey) }, 'on');
  }, [publicKey, show]);

  // Nothing left to wait for: the issue votes in the open (its own events
  // say when that changes), the result is out and every ballot is counted, or
  // the time for counting is over.
  const idle = !active || status === 'off' || status === 'unusable' || (!!reading && (
    (reading.phase === 'results' && reading.poll.counted + reading.poll.spoiled >= reading.poll.cast) || wentUncounted(reading.poll, reading.readAt)
  ));
  const tick = useCallback(() => (idle ? undefined : refresh()), [idle, refresh]);
  useLoadWhenReady(tick, active, REFRESH_MS);

  // The crowd is counted against the community's own member list.
  const voting = active && status === 'on';
  // Asked again while the list is missing: without it the page cannot count
  // the crowd, and a member could not vote until they reloaded.
  useEffect(() => {
    if (!(voting && communityId && serverUrl && publicKey && members === undefined)) return undefined;
    const ask = () => { dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId })); };
    ask();
    const again = window.setInterval(ask, REFRESH_MS);
    return () => window.clearInterval(again);
  }, [voting, communityId, serverUrl, publicKey, members, dispatch]);

  const view = useMemo((): SecretVoteView | null => {
    if (!active || !reading) return null;
    let peers: number | null = null;
    if (isReady && Array.isArray(members)) {
      const eligible = new Set(members.filter((m) => canParticipate(ruleFor('vote'), trustOf(m), true)).map((m) => m.toLowerCase()));
      peers = reading.state.members.filter((m) => eligible.has(m.toLowerCase())).length;
    }
    return {
      ...reading,
      peers,
      peersNeeded: Math.max(reading.poll.minRoll, MIN_VOTERS),
      papersOut: reading.phase === 'open' && papersAreOut(reading.state, reading.readAt),
      votingOpen: reading.phase === 'open' && votingIsOpen(reading.state),
    };
  }, [active, reading, members, isReady, ruleFor, trustOf]);

  return { status: active ? status : 'off', offered, view, refresh, reread };
}
