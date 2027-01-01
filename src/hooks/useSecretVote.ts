import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoadWhenReady } from './useLoadWhenReady';
import { useVoters, type Voters } from './useVoters';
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
  ownReading,
  readPapers,
  ballotsLost as askBallotsLost,
  boxesAway as askBoxesAway,
  boxesGettingReady,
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
import { voteNow } from '../services/pathway/voteClock';

/** `open`: ballots are taken. `closed`: no more ballots, the result not out yet. `results`: the result is out. */
type SecretVotePhase = 'open' | 'closed' | 'results';

/** What was read of an issue's secret vote, for the signed-in member. */
interface Reading {
  /** The issue this was read for: a reading never stands in for another issue's. */
  issue: string;
  link: BallotLink;
  state: SecretBallotState;
  poll: SecretPoll;
  /** This device's own digest of the vote: two readings of one vote have the same one. Empty for a vote that is not safe to vote in. */
  digest: string;
  phase: SecretVotePhase;
  /** The community the issue belongs to, and its members' ballot papers as last read. */
  papers: CommunityPapers;
  /** Where the signed-in member stands on the vote's roll. */
  enrolment: Enrolment;
  /** Where their ballot paper for the community is now: a vote goes by the one they had when it was set up. */
  paper: PaperPlace;
  /** The ballot this device made for the poll, if any. */
  mine: MyBallot | null;
  /** When this was read, in seconds by the corrected clock (voteClock.ts). */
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

/**
 * Why a member who could otherwise make a ballot cannot send one yet, when
 * nothing else on the page says it: who may vote is still being read
 * (`voters`) or could not be read (`voters-unknown`), or the boxes have not
 * answered yet (`checking`) or some do not carry the vote (`boxes`, named in
 * `waitingFor`). Null when Send may be on, or another note says why it is off.
 */
export type SendWait = 'voters' | 'voters-unknown' | 'checking' | 'boxes';
export function sendWaitsFor({ view, voters, boxesReady, waitingFor }: Pick<SecretVote, 'view' | 'voters' | 'boxesReady' | 'waitingFor'>): SendWait | null {
  if (!view || view.phase !== 'open' || view.mine || view.enrolment !== 'here' || !view.poll.safe) return null;
  if (!view.crowd) return voters.status === 'unknown' ? 'voters-unknown' : 'voters';
  if (boxesReady) return null;
  return waitingFor.length > 0 ? 'boxes' : 'checking';
}

/**
 * What a page may say of a vote planned as secret for which it has found no ballot: `waiting` before the planned
 * close; after it `never`, that nobody set it up, but only from a look made since that close, or a page that was
 * open or asleep since before the set-up would say it of a vote that was held; `reading` until there is such a look.
 */
export function setUpStanding({ awaited, closesAt }: AwaitedVote, noLinkAt: number | null, now = voteNow()): 'waiting' | 'reading' | 'never' {
  if (awaited === 'linked') return 'reading';
  const close = closesAt ? Date.parse(closesAt) : Number.NaN;
  if (!(now >= close)) return 'waiting';
  return noLinkAt !== null && noLinkAt >= close ? 'never' : 'reading';
}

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
  /**
   * When the last look that found no link to a ballot began, in ms by the corrected clock (voteClock.ts), while
   * `status` is `off`. A vote planned as secret was never set up only if a look made after its close says so.
   */
  noLinkAt: number | null;
  /** Reads everything again from the ballot's node. */
  refresh: () => Promise<void>;
  /**
   * Looks again at what this device itself holds (its ballot, its ballot
   * key), without asking any node, the member's own included. Used right
   * after a ballot is handed in: a request at that moment is one no other
   * member's page makes, and the member's node can be the ballot's node too.
   */
  reread: () => Promise<void>;
  /** After this device took a ballot key or a new paper: reads the community's papers again, from the member's own copy. Never after a ballot. */
  rereadPapers: () => Promise<void>;
  /** Whether every ballot box has said how it reads the open vote: until then no ballot is made, whatever `waitingFor` names. */
  boxesReady: boolean;
  /**
   * The ballot boxes the open vote waits for: those that did not yet say how
   * they read it. A secret ballot goes sealed between two boxes or waits, so
   * while this is not empty no ballot is made (castSecretVote). Their
   * addresses; empty when every box answered or the vote is not open.
   */
  waitingFor: string[];
  /** Whether those boxes all carry the vote and are only still reading it: a matter of seconds, and the page asks again soon. */
  gettingReady: boolean;
  /** Whether the people who may vote are known (`view.crowd` is counted against them), and how to read them again. */
  voters: Pick<Voters, 'status' | 'retry'>;
  /**
   * The ballot boxes that did not answer when the page last looked, while the vote is open (boxesAway):
   * a ballot one of them has to pass on or open waits until it is back, and is lost if it is not back
   * before the close. Looked at on a timer, the same for every member. Empty when all answered; null
   * until the page has heard from them, and kept as it was while this device reaches no box at all.
   */
  boxesAway: string[] | null;
  /**
   * Once voting has closed: at least how many ballots the boxes took and could not hand in (ballotsLost),
   * or null when no box says. Asked once per closed poll and count of ballots cast, by every reader alike.
   */
  ballotsLost: number | null;
}

/** What the page knows of a vote that is, or is about to be, secret, from its own reading of the issue. */
export interface AwaitedVote {
  /** `planned`: an author has still to set it up. `linked`: the issue names its ballot. Null for any other vote. */
  awaited?: 'planned' | 'linked' | null;
  /** When the vote is planned to close (ISO). */
  closesAt?: string | null;
}

const NONE: string[] = [];
const REFRESH_MS = 15_000;
/**
 * How often a page looks for the ballot of a vote that is still being set up. A node sends no events of an
 * issue it does not hold, so the page looks by itself: on a timer, the same for every member, before any ballot can exist.
 */
const LINK_AGAIN_MS = 30_000;
/** How often an open vote that waits for a box asks the boxes again: on a timer, the same for every member. */
const BOXES_AGAIN_MS = 60_000;
/**
 * And while the boxes only have to read a vote that has just opened (their next round, 15 s at most):
 * sooner, for the first QUICK_ASKS times. After that the vote waits like any other, once a minute.
 */
const BOXES_SOON_MS = 5_000;
const QUICK_ASKS = 12;

// By the corrected clock (voteClock.ts): a phone with a wrong date neither hides an open vote nor offers a closed one.
const phaseOf = (poll: SecretPoll, now = voteNow() / 1000): SecretVotePhase =>
  now < poll.closesAt ? 'open' : resultsAreOut(poll, now) ? 'results' : 'closed';

/**
 * An issue's secret vote, as the Vote stage shows it to the signed-in member.
 * Reads again every few seconds while the vote runs or is being counted: the
 * ballot lives on its organizer's node, which sends this page no events.
 * Those readings are the same for every member and keep their own rhythm,
 * whatever the member does (README, "What the organizer's node sees"). The
 * community's ballot papers come from the member's own copy of the community.
 */
export function useSecretVote(initiativeId: string | undefined, communityId?: string, { awaited = null, closesAt = null }: AwaitedVote = {}): SecretVote {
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
  const [shown, setShown] = useState<{ issue: string; status: SecretVote['status']; reading: Reading | null; noLinkAt?: number } | null>(null);
  const latest = useRef<Reading | null>(null);
  const turn = useRef(0);
  // The latest reading that landed. One that a later one overtook is dropped; one that is merely slow is
  // not, or a phone that needs longer than REFRESH_MS for a reading would never show the vote.
  const landed = useRef(0);
  const current = shown && shown.issue === initiativeId ? shown : null;
  const status: SecretVote['status'] = current?.status ?? 'loading';
  const reading = current?.reading ?? null;

  const show = useCallback((issue: string, next: Reading | null, nextStatus: SecretVote['status'], noLinkAt?: number) => {
    latest.current = next;
    setShown({ issue, status: nextStatus, reading: next, noLinkAt });
  }, []);

  // `stay`: a look that fails leaves "being set up" on screen, unless it is told that this no longer holds.
  const look = useCallback(async (stay?: (noLinkAt: number) => boolean) => {
    if (!active || !serverUrl || !publicKey || !initiativeId) return;
    const mine = ++turn.current;
    const began = voteNow();
    const overtaken = () => mine <= landed.current;
    const land = (next: Reading | null, nextStatus: SecretVote['status']) => {
      if (overtaken()) return;
      landed.current = mine;
      show(initiativeId, next, nextStatus, nextStatus === 'off' ? began : undefined);
    };
    try {
      // An issue's link to its ballot does not change once this device has seen it: it is read once, not at every look.
      const known = latest.current?.issue === initiativeId ? latest.current.link : null;
      const link = known ?? (await secretVoteLinkOf(serverUrl, publicKey, initiativeId));
      if (typeof link === 'string') {
        land(null, link === 'open' ? 'off' : 'unusable');
        return;
      }
      // A vote's roll is checked against its community's ballot papers: without the community there is no vote to show.
      if (!communityId) {
        land(null, 'unusable');
        return;
      }
      // The papers must be those of the issue's own community, not of whichever community a link names.
      if (!(await listsIssue(communityId, initiativeId))) {
        land(null, 'unusable');
        return;
      }
      const state = await readSecretBallot(link, true);
      const poll = issuePoll(state, initiativeId);
      const papers = poll ? await readPapers(communityId) : null;
      const enrolment = papers ? await enrolmentOf(state, papers, publicKey) : null;
      const paper = papers ? await paperPlace(papers, publicKey) : null;
      // A vote this app does not trust has no reading of its own to hold against the boxes: a roll that names a voter twice has no digest.
      const own = poll?.safe ? await ownReading(state) : null;
      // A slower, earlier reading must not replace a later one.
      if (overtaken()) return;
      if (!poll || !papers || !enrolment || !paper) {
        land(null, 'unusable');
        return;
      }
      try {
        rememberIssueBallot(initiativeId, link);
      } catch (err) {
        // The note is a help for later visits: storage that is full or refused does not hide the vote.
        console.warn('Could not note the ballot of this issue:', err);
      }
      land({ issue: initiativeId, link, state, poll, digest: own?.digest ?? '', phase: phaseOf(poll), papers, enrolment, paper, mine: myBallot(state, publicKey), readAt: voteNow() / 1000 }, 'on');
    } catch (err) {
      console.error('Failed to read the secret vote:', err);
      // A community from before ballot papers has no secret vote to show, however often it is asked.
      if (err instanceof Error && err.name === NO_BALLOT_PAPERS) {
        land(null, 'unusable');
        return;
      }
      // A reading that fails once the vote is on screen keeps what is shown.
      if (!overtaken()) {
        setShown((s) => (s && s.issue === initiativeId && (s.status === 'on' || (s.status === 'off' && !!stay?.(s.noLinkAt ?? 0)))
          ? s : { issue: initiativeId, status: 'error', reading: null }));
      }
    }
  }, [active, serverUrl, publicKey, initiativeId, communityId, show]);
  const refresh = useCallback(() => look(), [look]);

  const lookAgain = useCallback(async (fresh: boolean) => {
    const last = latest.current;
    if (!last || !publicKey) return;
    const papers = fresh ? await readPapers(last.papers.communityId, true).catch(() => last.papers) : last.papers;
    const enrolment = await enrolmentOf(last.state, papers, publicKey);
    const paper = await paperPlace(papers, publicKey);
    if (latest.current !== last) return;
    show(last.issue, { ...last, phase: phaseOf(last.poll), papers, enrolment, paper, mine: myBallot(last.state, publicKey) }, 'on');
  }, [publicKey, show]);
  const reread = useCallback(() => lookAgain(false), [lookAgain]);
  const rereadPapers = useCallback(() => lookAgain(true), [lookAgain]);

  // Nothing left to wait for: the issue votes in the open (its own events,
  // or the look below, say when that changes), the result is out and every ballot is counted, or
  // the time for counting is over.
  const idle = !active || status === 'off' || status === 'unusable' || (!!reading && (
    (reading.phase === 'results' && reading.poll.counted + reading.poll.spoiled >= reading.poll.cast) || wentUncounted(reading.poll, reading.readAt)
  ));
  const tick = useCallback(() => (idle ? undefined : refresh()), [idle, refresh]);
  useLoadWhenReady(tick, active, REFRESH_MS);

  // A vote that is still being set up: looked for on a timer while the page is visible, at once when the page's
  // own reading of the issue names the ballot, and once just after the planned close, whose words depend on it.
  const lookFor = active && status === 'off' ? awaited : null;
  useEffect(() => {
    if (!lookFor) return undefined;
    const close = closesAt ? Date.parse(closesAt) : Number.NaN;
    const again = () => void look((noLinkAt) => setUpStanding({ awaited: lookFor, closesAt }, noLinkAt) !== 'reading');
    if (lookFor === 'linked') again();
    const timer = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') again();
    }, LINK_AGAIN_MS);
    const left = close - voteNow();
    const atClose = left > 0 && left < 2 ** 31 - 1000 ? window.setTimeout(again, left + 50) : undefined;
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(atClose);
    };
  }, [lookFor, closesAt, look]);

  // Every page that shows an open vote asks the boxes how they read it, once, whether or not its member
  // votes: the question then says nothing about who is about to vote, and a ballot uses the answer.
  // Asked for once per vote as this device reads it (its digest), not per reading: a new reading of the
  // same vote neither asks again nor forgets what the boxes said.
  const toAsk = offered && reading?.phase === 'open' && reading.digest ? reading.digest : '';
  const [said, setSaid] = useState<{ digest: string; ready: boolean; boxes: string[]; soon: boolean } | null>(null);
  useEffect(() => {
    if (!toAsk) return undefined;
    let stopped = false;
    let again: number | undefined;
    let quick = 0;
    // While a box has not said how it reads the vote, asked again each minute, or sooner while the boxes
    // are only getting ready: the answer then comes from a timer that runs alike for every member who
    // has the page open, never from what they do.
    const ask = async () => {
      const open = latest.current;
      if (open?.digest !== toAsk) return;
      const answer = await checkWithBoxes(open.state);
      if (stopped) return;
      const ready = answer !== 'unknown';
      const soon = !ready && boxesGettingReady(open.link) && quick++ < QUICK_ASKS;
      setSaid({ digest: toAsk, ready, boxes: ready ? [] : boxesNotReady(open.link), soon });
      if (!ready) again = window.setTimeout(() => void ask(), soon ? BOXES_SOON_MS : BOXES_AGAIN_MS);
    };
    void ask();
    return () => {
      stopped = true;
      window.clearTimeout(again);
    };
  }, [toAsk]);
  const answer = said && toAsk && said.digest === toAsk ? said : null;
  const boxesReady = answer?.ready ?? false;
  const waitingFor = answer?.boxes ?? NONE;
  const gettingReady = answer?.soon ?? false;

  // While the vote is open, every page that shows it looks at the boxes once a minute, voter or not:
  // a member whose ballot waits for a box that is away is told at once, not minutes before the close.
  const watchBoxes = offered && reading?.phase === 'open' ? `${reading.link.contract} ${reading.link.poll}` : '';
  const [away, setAway] = useState<{ vote: string; boxes: string[] } | null>(null);
  useEffect(() => {
    if (!watchBoxes) return undefined;
    let stopped = false;
    const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
    const look = () => {
      if (hidden()) return;
      askBoxesAway().then(
        // Null (no box answered this device): keep what the page last knew rather than call every box away.
        (boxes) => { if (!stopped && boxes) setAway((was) => (was && was.vote === watchBoxes && was.boxes.join() === boxes.join() ? was : { vote: watchBoxes, boxes })); },
        () => undefined,
      );
    };
    look();
    const timer = window.setInterval(look, BOXES_AGAIN_MS);
    // A page that comes back into view looks at once, rather than at the next minute.
    const shown = () => { if (!hidden()) look(); };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', shown);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', shown);
    };
  }, [watchBoxes]);
  const boxesAwayNow = !watchBoxes ? NONE : away && away.vote === watchBoxes ? away.boxes : null;

  // Once voting has closed, every page that shows the vote asks the boxes how many voters they carried a
  // ballot for, voter or not, and says when ballots they took are missing from the count.
  const lostKey = offered && reading && reading.phase !== 'open' ? `${reading.link.contract} ${reading.link.poll} ${reading.poll.cast}` : '';
  const [lost, setLost] = useState<{ key: string; n: number | null } | null>(null);
  useEffect(() => {
    if (!lostKey || !reading) return undefined;
    let stopped = false;
    askBallotsLost(reading.link, reading.poll.cast).then(
      (n) => { if (!stopped) setLost({ key: lostKey, n }); },
      () => undefined,
    );
    return () => { stopped = true; };
    // Asked once per closed poll and count of ballots cast; `reading` changes with every look at the issue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lostKey]);
  const ballotsLostNow = lost && lost.key === lostKey ? lost.n : null;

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
  const { ids: voters, status: votersStatus, retry: retryVoters } = useVoters(initiativeId, communityId, { want: active && reading ? 'people' : 'rule' });

  const view = useMemo((): SecretVoteView | null => {
    if (!active || !reading) return null;
    // Counted once they are all known: a figure from half the answers would warn, or refuse, for nothing.
    const crowd = voters ? crowdOf(reading.state, reading.papers, voters) : null;
    return { ...reading, crowd, peersNeeded: Math.max(reading.poll.minRoll, MIN_VOTERS) };
  }, [active, reading, voters]);

  return { status: active ? status : 'off', offered, view, noLinkAt: (status === 'off' && current?.noLinkAt) || null, refresh, reread, rereadPapers, boxesReady, waitingFor, gettingReady, voters: { status: votersStatus, retry: retryVoters }, boxesAway: boxesAwayNow, ballotsLost: ballotsLostNow };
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
