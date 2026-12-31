// Shared shapes of the issue pathway redesign (PLAN.md section 5.1, W0-0).
// Names are fixed once wave 0 merges: fields may be added, never renamed.
import type { ReactNode } from 'react';
import type { InitiativeRoles } from '../services/initiativeRoles';
import type { VoteRules } from '../services/pathway/decisions';
import type { Timetable } from '../services/pathway/shortPath';

export type { VoteRules };

export type Step = 'problem' | 'discussion' | 'proposals' | 'vote' | 'mandate';

/** Who is reading, as far as the box is concerned. */
export type Person = 'author' | 'member' | 'unverified' | 'notOnList' | 'nonMember' | 'organisation';

/** A message to show: its key, English default, and what fills it. `count` picks a plural form. */
export interface Msg {
  key: string;
  en: string;
  params?: Record<string, string | number>;
  count?: number;
}

export type ActionId = 'second' | 'addCause' | 'addSolution' | 'toBallot' | 'backMandate' | 'pledge' | 'getVerified' | 'join' | 'newIssueFrom';
export type MoveId = 'toCauses' | 'toSolutions' | 'startVote' | 'endVote' | 'publish' | 'openSolutions' | 'finishSolutions';
export type AuthorTool = 'planDate' | 'moveDate' | 'changeClose' | 'editProblem' | 'addMover' | 'tellMembers';

export interface VoteChange {
  at: string;
  by: string;
  closesAt: string;
}

/** What the box needs besides, for an issue on the short pathway (services/pathway/shortPath.ts). */
export interface ShortInput {
  timetable: Timetable;
  /** The contract is at `discussion`: the first of the two calls that open solutions is done. `stage` is then 'proposals'. */
  opening: boolean;
  /** The movers' names joined with "or" ("Amina or Tomás"). */
  moversOr: string;
  /** The starter's name for a sentence; '' when unknown. */
  starter: string;
}

export interface ProgressInput {
  /** The step the page shows. A short issue at `discussion` reads 'proposals' here (`pathStage`). */
  stage: Step;
  person: Person;
  isMover: boolean;
  /** The movers' names, ready for a sentence ("Amina Wanjiru and Ben Otieno"). */
  movers: string;
  firstMover: string;
  /** For a mover: the other movers' names ("Only you and {names} can …"); '' or absent when they move it alone. */
  otherMovers?: string;
  me: {
    seconded: 'up' | 'down' | null;
    voted: boolean;
    /** Secret vote: this device made a ballot that is not in yet. */
    ballotWaiting?: boolean;
    vouches: number;
    vouchesNeeded: number;
    /** At the Mandate, as the page's own section has read it: they agree with the result. Absent: not known. */
    agreed?: boolean;
    /** The same for an open pledge of theirs; null while not read. */
    pledged?: boolean | null;
  };
  counts: {
    members: number;
    seconds: number;
    needed: number;
    causes: number | null;
    solutions: number | null;
    onBallot: number | null;
    voters: number | null;
    canVote: number | null;
    roll: number | null;
  };
  vote: {
    mode: 'open' | 'secret' | null;
    /** Secret vote: false until an author has set it up, so no voter list exists yet. Left out: it does. */
    listMade?: boolean;
    closesAt: string | null;
    /** Secret vote: when its results can be read (the poll's opening time, after the close). */
    resultsAt?: string | null;
    close: 'fixed' | 'advisory' | 'none';
    closed: boolean;
    counted: boolean;
    /** At the Mandate of a secret vote: its ballots are still being opened, as its section read it. */
    counting?: boolean;
    outcome: 'winner' | 'tied' | 'empty' | null;
    lastChange: VoteChange | null;
  };
  plannedUntil: string | null;
  rules: VoteRules;
  voteRule: 'members' | 'verified';
  /** A members vote that started before this reader joined: they cannot vote in it. */
  joinedLate?: boolean;
  /** Who can vote could not be read on this device: nothing is said about it, and no ballot is offered. */
  votersUnread?: boolean;
  secretOffered: boolean;
  community: string;
  now: string;
  /**
   * Set only for a short issue. `plannedUntil` is then `agreeBy` at Problem and `solutionsUntil` at
   * Solutions, `counts.seconds` leaves the starter out, and `counts.needed` is `shortSecondsNeeded`.
   */
  short?: ShortInput;
}

export interface ProgressView {
  heading: Msg;
  you: Msg | null;
  action: ActionId | null;
  status: Msg[];
  /** The entries of `status` that say what is true so far (its counts): the box sets them in bold. */
  facts: Msg[];
  remind: boolean;
  verifyLine: Msg[] | null;
  authorRow: {
    /**
     * Null when there is nothing to say to them: at an open vote with a kept closing time (nobody has to move
     * it on), and at the Mandate while how the vote ended is not known.
     */
    sentence: Msg | null;
    move: MoveId | null;
    disabledReason: Msg | null;
    more: AuthorTool[];
    /** Short issues: why the starter may want to add a co-author now; null when there is nothing to offer. */
    offerCoAuthor?: Msg | null;
  } | null;
}

export interface MoveEffects {
  does: Msg[];
  warnings: Msg[];
  refusal: Msg | null;
  ballot: { on: string[]; off: { id: string; why: 'merged' | 'noBacker' }[] } | null;
}

/** Stored in the issue's `vote_plan` property when a vote starts. Names no member. */
export interface VotePlanV1 {
  v: 1;
  mode: 'open' | 'secret';
  rules: VoteRules;
  closesAt: string | null;
  setAt: string;
  setBy: string;
  ballot: string[];
  leftOff: { id: string; why: 'merged' | 'noBacker' }[];
  /**
   * A vote of verified members: how many could vote when it started. A record for its result, never a rule:
   * who may vote is asked of `voters.ts`. Left out by apps from before 29 Dec 2026, and when it was not known.
   */
  couldVote?: number;
  ballotAt?: string;
  changes: VoteChange[];
}

/**
 * The plan of a members vote (`v: 2`): every member on the community's list when it started may
 * vote. An app from before it cannot read it, so it offers no ballot and rewrites nothing.
 */
export interface VotePlanV2 extends Omit<VotePlanV1, 'v' | 'couldVote'> {
  v: 2;
  who: 'members';
  /** How many members the community had when the vote started: the first `listed` of its list may vote. */
  listed: number;
  /** How many of them joined in the 7 days before. Left out when the join times could not be read. */
  recent?: number;
}

/** What `vote_plan` holds. A `v: 1` plan, and a vote with no plan, is a vote of verified members, for good. */
export type VotePlan = VotePlanV1 | VotePlanV2;

/** A step's planned end, set by a mover ("planned until"). */
export interface StagePlanV1 {
  v: 1;
  stage: Step;
  until: string | null;
}

export interface StageLogEntry {
  stage: Step;
  at: string;
  by: string;
  eligible?: number;
  voters?: number;
  nonVerifiedBallots?: number;
  offBallotBallots?: number;
  /** A members vote: ballots from people who were not on its list. They are not counted. */
  notOnListBallots?: number;
  /** Leaving Problem: how many members the community had. */
  members?: number;
  ended?: 'atClose' | 'allVoted' | 'byMover';
}

/** What an issue says about itself (W0-5 `useIssueDetails`). No fallback words. */
export interface IssueDetails {
  title: string;
  text: string;
  sources: { url: string; title?: string }[];
  countries: string[];
  author: string;
  createdAt: string | null;
}

export interface IssueSnapshot {
  loadState: 'loading' | 'ready' | 'error';
  /** The stage on the network now. */
  liveStage: Step;
  /** The stage the page shows: held at the old one until the person chooses to see the new. */
  shownStage: Step;
  show(): void;
  details: IssueDetails | null;
  roles: InitiativeRoles | null;
  tally: { up: number; down: number } | null;
  properties: Record<string, string>;
  /**
   * The properties have been read at least once. Until then `properties` is empty, which is not
   * "no plan": a vote's screens wait (or say the read failed) instead of showing the old ballot.
   */
  propertiesKnown: boolean;
  stream: 'open' | 'reconnecting' | 'closed';
  checkedAt: string | null;
  stageChange: { from: Step; to: Step; at: string } | null;
}

// Component props: wave 1 builds the components against these.

export interface IssueSectionProps {
  id: string;
  heading: string;
  count?: number;
  right?: ReactNode;
  contextRow?: boolean;
  open?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}

export interface VoteBarProps {
  used: number;
  pool: number;
  canSend: boolean;
  sending: boolean;
  onSend: () => void;
}

export interface ShareMessageButtonProps {
  kind: 'tellMembers' | 'remindMover' | 'remindPeople' | 'askBackers' | 'askSeconders';
  issueId: string;
  communityId: string;
  stage: Step;
}

export interface IssueCardProps {
  issueId: string;
  communityId: string;
  /** The issue's node and agent, for its page's address. */
  host: string;
  agent: string;
  title: string;
  text: string;
  stage: Step;
  /**
   * The meta line's person: the author's name as `displayNameFor(…, { midSentence: true })` gives it
   * ('' when unknown). The card builds the line around it: community (if given), author, one count, time.
   */
  meta: string;
  /** The card's last row in place of its own (`useNowNextLine`'s words): words only, no frame and no control. */
  nowLine?: ReactNode;
  /** Shown first in the meta line (the stage feed, the home page). */
  communityName?: string;
  /** When the issue was started, ms since 1970: the meta line's time. */
  createdAt?: number;
  /** People who can vote, when the page knows it: the Vote count reads "7 of 12 voted" instead of "7 people voted". */
  canVote?: number | null;
  /**
   * The issue follows the short pathway (three steps and a result). Absent or false: five steps.
   * Null: could not be read, so the card names the step without a number.
   */
  short?: boolean | null;
  /** False while the list has not read the issue's stage: the step line waits, and nothing is read. Default true. */
  stepKnown?: boolean;
  /** An example card (demo sample feed): not a link, reads nothing. */
  sample?: boolean;
  /** The issue's community is starred (home page): a star before its name. */
  starred?: boolean;
  /** The title's heading level: 3 under a feed's h2 (default), 2 where the page has no h2 above the cards. */
  headingLevel?: 2 | 3;
}

export interface StartVoteSheetProps {
  issueId: string;
  communityId: string;
  onDone: () => void;
  secretChoice?: ReactNode;
}
