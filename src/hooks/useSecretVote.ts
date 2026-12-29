import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoadWhenReady } from './useLoadWhenReady';
import { useVoters } from './useVoters';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchCommunityMembers } from '../store/slices/communitiesSlice';
import { isDemoDataMode } from '../services/dataMode';
import { secretVoteLinkOf, secretVoteOffered } from '../services/secretVote';
import { NO_BALLOT_PAPERS, listsIssue } from '../services/contracts/glokiEngageCommunity';
import {
  MIN_VOTERS,
  crowdOf,
  enrolmentOf,
  paperPlace,
  issuePoll,
  myBallot,
  readPapers,
  boxesNotReady,
  checkWithBoxes,
  readSecretBallot,
  recountPoll,
  rememberIssueBallot,
  resultsAreOut,
  wentUncounted,
  type BallotLink,
  type CommunityPapers,
  type Enrolment,
  type MyBallot,
  type PaperPlace,
  type SecretBallotState,
  type SecretPoll,
} from '../services/contracts/secretBallot';
import type { Crowd } from '../services/ballot/crowd';

/** `open`: ballots are taken. `closed`: no more ballots, the result not out yet. `results`: the result is out. */
type SecretVotePhase = 'open' | 'closed' | 'results';

/** What was read of an issue's secret vote, for the signed-in member. */
interface Reading {
  /** The issue this was read for: a reading never stands in for another issue's. */
  issue: string;
  link: BallotLink;
  state: SecretBallotState;
  poll: SecretPoll;
  phase: SecretVotePhase;
  /** The community the issue belongs to, and its members' ballot papers as last read. */
  papers: CommunityPapers;
  /** Where the signed-in member stands on the vote's roll. */
  enrolment: Enrolment;
  /** Where their ballot paper for the community is now: a vote goes by the one they had when it was set up. */
  paper: PaperPlace;
  /** The ballot this device made for the poll, if any. */
  mine: MyBallot | null;
  /** When this was read, in seconds. */
  readAt: number;
}

export type SecretVoteView = Reading & {
  /**
   * The roll held against the community's own ballot papers and its members
   * who may vote (services/ballot/crowd.ts): the crowd a ballot hides in,
   * counted here, not taken from the organizer. Null until the community's
   * members are known.
   */
  crowd: Crowd | null;
  /** How many fellow voters it takes before this device makes a ballot. */
  peersNeeded: number;
};

/** Whether the member can make a ballot now. */
export const canCastSecretVote = (view: SecretVoteView): boolean =>
  view.phase === 'open' && !view.mine && view.enrolment === 'here' && view.poll.safe &&
  !!view.crowd && view.crowd.peers >= view.peersNeeded;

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
  /**
   * The ballot boxes the open vote waits for: those that did not yet say how
   * they read it. A secret ballot goes sealed between two boxes or waits, so
   * while this is not empty no ballot is made (castSecretVote). Their
   * addresses; empty when every box answered or the vote is not open.
   */
  waitingFor: string[];
}

const REFRESH_MS = 15_000;
/** How often an open vote that waits for a box asks the boxes again: on a timer, the same for every member. */
const BOXES_AGAIN_MS = 60_000;

const phaseOf = (poll: SecretPoll): SecretVotePhase =>
  Date.now() / 1000 < poll.closesAt ? 'open' : resultsAreOut(poll) ? 'results' : 'closed';

/**
 * An issue's secret vote, as the Vote stage shows it to the signed-in member.
 * Reads again every few seconds while the vote runs or is being counted: the
 * ballot lives on its organizer's node, which sends this page no events.
 * Those readings are the same for every member and keep their own rhythm,
 * whatever the member does (README, "What the organizer's node sees"). The
 * community's ballot papers come from the member's own copy of the community.
 */
export function useSecretVote(initiativeId: string | undefined, communityId?: string): SecretVote {
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => (communityId ? s.communities.communityMembers[communityId] : undefined));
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
      // A vote's roll is checked against its community's ballot papers: without the community there is no vote to show.
      if (!communityId) {
        if (mine === turn.current) show(initiativeId, null, 'unusable');
        return;
      }
      // The papers must be those of the issue's own community, not of whichever community a link names.
      if (!(await listsIssue(communityId, initiativeId))) {
        if (mine === turn.current) show(initiativeId, null, 'unusable');
        return;
      }
      const state = await readSecretBallot(link, true);
      const poll = issuePoll(state, initiativeId);
      const papers = poll ? await readPapers(communityId) : null;
      const enrolment = papers ? await enrolmentOf(state, papers, publicKey) : null;
      const paper = papers ? await paperPlace(papers, publicKey) : null;
      // A slower, earlier reading must not replace a later one.
      if (mine !== turn.current) return;
      if (!poll || !papers || !enrolment || !paper) {
        show(initiativeId, null, 'unusable');
        return;
      }
      rememberIssueBallot(initiativeId, link);
      show(initiativeId, { issue: initiativeId, link, state, poll, phase: phaseOf(poll), papers, enrolment, paper, mine: myBallot(state, publicKey), readAt: Date.now() / 1000 }, 'on');
    } catch (err) {
      console.error('Failed to read the secret vote:', err);
      // A community from before ballot papers has no secret vote to show, however often it is asked.
      if (err instanceof Error && err.name === NO_BALLOT_PAPERS) {
        if (mine === turn.current) show(initiativeId, null, 'unusable');
        return;
      }
      // A reading that fails once the vote is on screen keeps what is shown.
      if (mine === turn.current) setShown((s) => (s && s.issue === initiativeId && s.status === 'on' ? s : { issue: initiativeId, status: 'error', reading: null }));
    }
  }, [active, serverUrl, publicKey, initiativeId, communityId, show]);

  const reread = useCallback(async () => {
    const last = latest.current;
    if (!last || !publicKey) return;
    // The papers are the member's own copy of their community: reading them again asks the ballot's node nothing.
    const papers = await readPapers(last.papers.communityId, true).catch(() => last.papers);
    const enrolment = await enrolmentOf(last.state, papers, publicKey);
    const paper = await paperPlace(papers, publicKey);
    if (latest.current !== last) return;
    show(last.issue, { ...last, phase: phaseOf(last.poll), papers, enrolment, paper, mine: myBallot(last.state, publicKey) }, 'on');
  }, [publicKey, show]);

  // Nothing left to wait for: the issue votes in the open (its own events
  // say when that changes), the result is out and every ballot is counted, or
  // the time for counting is over.
  const idle = !active || status === 'off' || status === 'unusable' || (!!reading && (
    (reading.phase === 'results' && reading.poll.counted + reading.poll.spoiled >= reading.poll.cast) || wentUncounted(reading.poll, reading.readAt)
  ));
  const tick = useCallback(() => (idle ? undefined : refresh()), [idle, refresh]);
  useLoadWhenReady(tick, active, REFRESH_MS);

  // Every page that shows an open vote asks the boxes how they read it, once, whether or not its member
  // votes: the question then says nothing about who is about to vote, and a ballot uses the answer.
  const openState = reading?.phase === 'open' ? reading.state : null;
  const [waiting, setWaiting] = useState<{ state: SecretBallotState; boxes: string[] } | null>(null);
  useEffect(() => {
    if (!(openState && offered)) return undefined;
    let stopped = false;
    let again: number | undefined;
    // While a box has not said how it reads the vote, asked again each minute: the answer then comes
    // from a timer that runs alike for every member who has the page open, never from what they do.
    const ask = async () => {
      const answer = await checkWithBoxes(openState);
      if (stopped) return;
      setWaiting({ state: openState, boxes: answer === 'unknown' ? boxesNotReady(openState.link) : [] });
      if (answer === 'unknown') again = window.setTimeout(() => void ask(), BOXES_AGAIN_MS);
    };
    void ask();
    return () => {
      stopped = true;
      window.clearTimeout(again);
    };
  }, [openState, offered]);
  const waitingFor = waiting && waiting.state === openState ? waiting.boxes : [];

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

  // The people who may vote, by the vote's own rule (hooks/useVoters.ts). Asked once the ballot was read, as before.
  const { ids: voters } = useVoters(initiativeId, communityId, { want: active && reading ? 'people' : 'rule' });

  const view = useMemo((): SecretVoteView | null => {
    if (!active || !reading) return null;
    // Counted once they are all known: a figure from half the answers would warn, or refuse, for nothing.
    const crowd = voters ? crowdOf(reading.state, reading.papers, voters) : null;
    return { ...reading, crowd, peersNeeded: Math.max(reading.poll.minRoll, MIN_VOTERS) };
  }, [active, reading, voters]);

  return { status: active ? status : 'off', offered, view, refresh, reread, waitingFor };
}

/**
 * A finished secret vote counted again on this device (services/contracts/
 * secretBallot.ts, recountPoll): `agrees`, `differs`, or null while it runs,
 * before the result is out, or when this device cannot say either (the result
 * then stands as the ledger shows it, without this device's word for it).
 */
export function useRecount(view: SecretVoteView | null): 'agrees' | 'differs' | null {
  const [found, setFound] = useState<{ key: string; verdict: 'agrees' | 'differs' | null } | null>(null);
  const state = view?.phase === 'results' ? view.state : null;
  // Everything the page shows of the count: other totals are counted again.
  const key = state?.poll
    ? [state.link.contract, state.link.poll, state.poll.counted, state.poll.spoiled, state.poll.totals.join(), state.commitments.join()].join('/')
    : '';
  useEffect(() => {
    if (!state || !key) return undefined;
    let cancelled = false;
    recountPoll(state).then(
      // Ballots only their voter could open, or that nobody opened in time: neither "every ballot checks out" nor "a different result".
      (r) => { if (!cancelled) setFound({ key, verdict: r.agrees ? (r.byHand ? null : 'agrees') : r.left ? null : 'differs' }); },
      (err: unknown) => console.error('Failed to count the vote again:', err),
    );
    return () => { cancelled = true; };
    // A new reading of the same result asks nothing new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return found && found.key === key ? found.verdict : null;
}
