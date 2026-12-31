// The pilot round's shared types (docs/PILOT.md). Every package of the pilot
// build reads these; none redefines them. Times are milliseconds since 1970
// unless a field says ISO. Ids of people are agent ids (checksummed 0x…).
//
// Shared file: change it only with the chair, never from a package branch.

// ─── Where a round is ───────────────────────────────────────────────────────

/** A round's address: the issue contract and where it lives. Comes from the route. */
export interface RoundRef {
  /** The node that hosts the round's issue (the organizer's node), as an address. */
  server: string;
  /** The organizer's agent id on that node. */
  agent: string;
  /** The community contract the round belongs to. */
  community: string;
  /** The round's issue contract. */
  round: string;
}

/** A published record's address (docs/PILOT.md, decision 10): an open issue. */
export interface RecordRef {
  /** The node that hosts the record. */
  server: string;
  /** The agent that published it. */
  agent: string;
  /** The record's issue contract. */
  record: string;
}

// ─── Settings ───────────────────────────────────────────────────────────────

export type BallotKind = 'approval' | 'quadratic';

/** A live moment of the round: kickoff, draft clinic, vote opens, reveal. */
export interface Moment {
  /** `kickoff`, `clinic`, `voteOpens`, `reveal`, or an organizer's own key. */
  key: string;
  /** When it starts, ISO 8601 in UTC. */
  at: string;
  /** How long it lasts, in minutes (default 45). */
  minutes?: number;
  /** The call's link, if it is a call. https only. */
  link?: string;
}

/** The research part's settings. Empty `consentVersion` switches research off in the real layer. */
export interface ResearchSettings {
  /** The approved consent text's version; empty until the researchers' ethics text exists. */
  consentVersion: string;
  /** Kept for older rounds and not read: the consent text's own configuration names the survey (`consentText.ts`). */
  surveyVersion: string;
  /** Kept for older rounds and not read: the researchers' form comes from the build (`consentText.ts`), never from an organizer. */
  handover: string;
}

/** The issue property `pilot_round`: a round's rules, fixed by the organizer. */
export interface RoundSettings {
  /** Format version, 1. */
  v: 1;
  /** The method that decides; fixed once voting opens. */
  decides: BallotKind;
  /** Credits on the quadratic ballot. */
  credits: number;
  /** Co-signers a draft needs besides its author to reach the ballot. */
  minCosigners: number;
  /** Current drafts one person may have. */
  maxDraftsPerPerson: number;
  /** Longest draft, title and body together, in characters. */
  textLimit: number;
  /** ISO: joining and writing end, and voting may open. */
  joinBy: string;
  /** ISO: both ballots close and the result opens. */
  voteCloses: string;
  /** The round's live moments, in order. */
  moments: Moment[];
  /** The research part. */
  research: ResearchSettings;
}

/** Where a round stands. */
export type RoundPhase =
  /** Drafts are written and co-signed; no ballot yet. */
  | 'writing'
  /** Both polls are open. */
  | 'voting'
  /** Voting has closed and the ballots are not all opened yet. */
  | 'counting'
  /** The count is done. */
  | 'result';

/** A round, as its home page needs it. */
export interface Round {
  /** Its address. */
  ref: RoundRef;
  /** The question being decided (the issue's title). */
  title: string;
  /** A paragraph of context (the issue's body). */
  brief: string;
  /** The organizer's agent id. */
  organizer: string;
  /** The organizer's name as members see it. */
  organizerName: string;
  /** The community's name. */
  communityName: string;
  /** Its rules. */
  settings: RoundSettings;
  /**
   * The phase as far as the round's issue alone tells: `writing` until the
   * ballot link exists, `voting` until `voteCloses`, `counting` after, `result`
   * once a record is published. Screens that hold the ballots' state refine
   * `counting` with `phaseOf` (rules.ts).
   */
  phase: RoundPhase;
  /** The ballot link (`pilot_ballot`), once both polls are open. */
  ballot: BallotLink | null;
  /** The published record (`pilot_record`), once the organizer published it. */
  record: RecordRef | null;
}

/** A round in a list (the landing page, a community's rounds). */
export interface RoundSummary {
  ref: RoundRef;
  title: string;
  communityName: string;
  phase: RoundPhase;
}

/** What the organizer fills in to start a round. */
export interface NewRound {
  /** The community the round is for. */
  community: string;
  /** The question being decided. */
  title: string;
  /** A paragraph of context. */
  brief: string;
  /** Its rules. */
  settings: RoundSettings;
}

// ─── People ─────────────────────────────────────────────────────────────────

/** A member of the round's community. */
export interface Member {
  /** Agent id. */
  agent: string;
  /** Display name; empty when the profile has none yet. */
  name: string;
  /** ISO 3166-1 alpha-2, or empty. */
  country: string;
  /** Whether they hold a ballot paper in the community (needed to be on the roll). */
  hasPaper: boolean;
}

/** Alias kept for the home page's "who is here". */
export type Presence = Member;

/** How a signed-in person stands to the round's community. */
export type Membership =
  /** Enrolled. */
  | 'member'
  /** A member let them in; they can join now. */
  | 'letIn'
  /** Not let in yet (or the community does not answer strangers). */
  | 'stranger';

/**
 * Where a member's ballot paper is. A vote goes by the last paper a member
 * took before the list of voters closed, and only the browser that took it
 * can vote with it.
 */
export type PaperPlace =
  /** This browser holds it. */
  | 'here'
  /** They have one, and another phone or browser holds it. */
  | 'elsewhere'
  /** They have none yet. */
  | 'none';

// ─── Writing ────────────────────────────────────────────────────────────────

/** A person shown beside a draft or a comment. */
export interface Signer {
  agent: string;
  name: string;
  country: string;
}

/**
 * One proposal on the round's issue, read as a draft. The stored text is the
 * title on the first line, an empty line, then the body (`splitDraftText`).
 */
export interface Draft {
  /** The proposal's id on the contract (1, 2, …). */
  id: number;
  /** The first line of the stored text. */
  title: string;
  /** The rest of the stored text. */
  body: string;
  /** Author's agent id. */
  author: string;
  /** Author's display name. */
  authorName: string;
  /** Author's country (alpha-2), or empty. */
  country: string;
  /** When it was written. */
  at: number;
  /** The id this one revises (`replaces:<id>` in `sources`, same author only), or null. */
  replaces: number | null;
  /** The first draft of its chain: decides ballot order and never changes. */
  rootId: number;
  /** Its place in the chain, from 1. */
  revision: number;
  /** Who co-signed this very text (co-signatures do not carry over to a revision). */
  cosigners: Signer[];
}

/** What a person types for a draft. */
export interface DraftText {
  title: string;
  body: string;
}

/** A comment in the round's one discussion thread. */
export interface RoundComment {
  id: number;
  author: string;
  authorName: string;
  country: string;
  text: string;
  at: number;
  /** The comment it answers, or 0. */
  parentId: number;
  /** The draft it is about (category `draft:<id>`), or null for the round. */
  about: number | null;
}

/** What a person types for a comment. */
export interface NewComment {
  text: string;
  parentId?: number;
  about?: number | null;
}

// ─── The two ballots ────────────────────────────────────────────────────────

/** The issue property `pilot_ballot`: where the round's two polls are. */
export interface BallotLink {
  v: 1;
  /** The `SecretBallot` contract. */
  contract: string;
  /** The node that hosts it. */
  server: string;
  /** The organizer's agent id there. */
  agent: string;
  /** Poll number of the deciding method (1). */
  deciding: number;
  /** Poll number of the comparison method (2). */
  comparison: number;
}

/** What the boxes said about a poll when the page showed the open vote. */
export type BoxCheck =
  /** Not asked yet. */
  | 'unknown'
  /** Being asked. */
  | 'checking'
  /** The boxes' reading matches this device's. */
  | 'agree'
  /** A box reads the vote differently: do not vote. */
  | 'differ'
  /** No box answered. */
  | 'unreachable';

/** What this device kept of a ballot it sent. Never leaves the device as is. */
export interface BallotReceipt {
  kind: BallotKind;
  /** Poll number. */
  poll: number;
  /** When it was sent. */
  sentAt: number;
  /** A short code to show the person; says nothing about the choices. */
  receiptCode: string;
  /** Approval ballot: the draft ids approved. */
  approval?: number[];
  /** Quadratic ballot: votes per draft id (a vote count costs its square). */
  quadratic?: Record<number, number>;
  /**
   * Whether the ballot is on the public ledger, as this page last read it.
   * `true`: it is there.
   * `null`: not known, or not due yet. The boxes hold it and put ballots on
   * the ledger together, by a time they named. Nothing is wrong and there is
   * nothing to do.
   * `false`: a reading made after that time does not show it. Only then
   * offer to send it again; the same ballot goes, and it cannot count twice.
   */
  onLedger: boolean | null;
}

/** One of the two polls. */
export interface PollState {
  kind: BallotKind;
  /** Poll number in the ballot contract. */
  poll: number;
  /** Whether this poll decides. */
  deciding: boolean;
  /** The draft ids on the ballot, in ballot order (from the labels). */
  draftIds: number[];
  /** The labels as stored (`<id>:<hash>`), same order. */
  labels: string[];
  /** Credits, quadratic only (0 otherwise). */
  credits: number;
  /** When voting closes. */
  closesAt: number;
  /** Ballots on the ledger, when known. */
  cast: number | null;
  /** Whether the poll's ballots are opened and counted. */
  counted: boolean;
  /** This device's ballot, if it sent one. */
  myReceipt: BallotReceipt | null;
  /** The boxes' answer for this poll. */
  boxCheck: BoxCheck;
}

/** The round's two polls as one page needs them. */
export interface TwoBallotState {
  /**
   * `none`: no ballot yet. `open`: voting. `closed`: closed, being opened.
   * `counted`: both counted. `unusable`: the link is not the one this device
   * first saw, the build names no boxes, or the vote cannot be trusted; say
   * `reason`, and never offer voting.
   */
  status: 'none' | 'open' | 'closed' | 'counted' | 'unusable';
  /** Why it is unusable, in plain words for a log (screens have their own text). */
  reason?: string;
  /**
   * `voter-list`: the voter list, as the organizer's server gives it, cannot be
   * trusted, because it names a voter twice. `voter-unknown`: it holds a paper
   * of nobody this device knows, which may only mean that its copy of the
   * community is behind. Screens say which, and never show a number from that list.
   */
  cause?: 'voter-list' | 'voter-unknown';
  /** The link, when there is one. */
  link: BallotLink | null;
  /** People on the roll. */
  rollSize: number;
  /** Whether this device holds a paper that is on the roll; null when not known. */
  onRoll: boolean | null;
  /**
   * Members with a ballot paper who are not on the voter list. People who
   * joined after voting opened are always among them. Left out when not known.
   */
  absent?: number;
  /** Agent ids of the people on the voter list, whichever of their papers it names. Left out when not known. */
  voters?: string[];
  /** The polls by method; null when status is `none` or `unusable`. */
  approval: PollState | null;
  quadratic: PollState | null;
}

/** What a person chose, before sending. */
export interface TwoBallotChoices {
  /** Draft ids approved. */
  approval: number[];
  /** Votes per draft id, whole numbers from 0; the squares must sum to at most the credits. */
  quadratic: Record<number, number>;
}

/** Steps of sending, for the progress line. */
export type SendStep =
  /** Checking the vote once more against what this device saw. */
  | 'checking'
  /** Making the ballots' proofs (the slow part on a phone). */
  | 'proving'
  /** Sealing them for the boxes. */
  | 'sealing'
  /** Handing them in. */
  | 'sending'
  /** Both are with the boxes. */
  | 'done';

export interface SendProgress {
  step: SendStep;
  /** Which ballot is being worked on, when the step is per ballot. */
  kind?: BallotKind;
  /** A rough fraction done, 0 to 1. */
  fraction: number;
}

export interface SendOptions {
  /** Send only the deciding ballot (the research part is never a condition for voting). */
  decidingOnly?: boolean;
}

/**
 * Why a ballot did not go in. `closed`: the boxes said that voting had closed
 * before it did. It never goes again, so nothing may offer that. As far as this
 * device knows it is not counted; only the ledger can say, because a box may
 * have taken it at an earlier try. `closed-here`: only this device's clock said
 * so. It holds no longer than the page reads the vote as closed: once the clock
 * is put right and the vote is open, the ballot can go.
 */
export type SendFailure = 'network' | 'box' | 'refused' | 'closed' | 'closed-here' | 'unknown';

/** How sending ended. Choices stay on the device either way. */
export interface SendOutcome {
  /** The ballots that reached a box. */
  sent: BallotKind[];
  /** The ballots that did not, with why and a code to paste into a box's page. */
  failed: { kind: BallotKind; reason: SendFailure; pasteCode?: string }[];
  /** Receipts for what was sent. */
  receipts: BallotReceipt[];
}

/** A ballot to hand in at a ballot box's own page. */
export interface PasteCode {
  /** The sealed ballot as text. The box it is for passes it on and cannot read it. */
  code: string;
  /** That box's page; null when there is none (the sample round). */
  page: string | null;
}

/** What the organizer gives to open the two polls. */
export interface TwoBallotSetup {
  /** The ballot list (`ballotList` in rules.ts), in order. */
  drafts: Draft[];
  /** When both polls close. */
  closesAt: number;
}

// ─── Result ─────────────────────────────────────────────────────────────────

/** One method's count. */
export interface MethodResult {
  kind: BallotKind;
  /** Total per draft id: approvals, or summed votes. */
  totals: Record<number, number>;
  /** Draft ids, best first; equal totals in ballot order. */
  order: number[];
  /** Rank per draft id from 1; equal totals share a rank. */
  rank: Record<number, number>;
  /** Ballots on the ledger. */
  cast: number;
  /** Ballots counted. */
  counted: number;
  /** Ballots that could not be counted. */
  spoiled: number;
}

/** How the two methods compare. */
export interface Agreement {
  /** Both put the same draft first (ties aside). */
  sameWinner: boolean;
  /** Kendall's tau-b between the two rankings, -1 to 1; null with fewer than two drafts or no spread. */
  rankCorrelation: number | null;
  /** How many drafts are in both top threes (or top n with fewer drafts). */
  top3Overlap: number;
}

/** The round's result under the fixed rules. */
export interface RoundResult {
  /** The method that decides, counted. */
  deciding: MethodResult;
  /** The other method, counted; null when nobody sent it or it is not counted. */
  comparison: MethodResult | null;
  /** The winning draft id; null when no ballot was counted. */
  winner: number | null;
  /** Whether the deciding method tied at the top, and what broke it (decision 7). */
  tie: { tied: number[]; brokenBy: 'none' | 'comparison' | 'earlier' };
  /** The comparison; null without a counted comparison. */
  agreement: Agreement | null;
  /** People on the roll. */
  eligible: number;
}

/** What this device's own recount says. */
export interface RecountVerdict {
  /** `matches`: this device counted the ballots itself and got the ledger's totals. */
  state: 'pending' | 'running' | 'matches' | 'differs' | 'unavailable';
  /** When the recount finished. */
  at?: number;
  /** Ballots this device checked. */
  ballots?: number;
  /**
   * How many of them only their voter could open, by hand, and did: this device
   * cannot see what they say, only that the totals leave room for them. Beside
   * `matches` a screen must say so. Left out when none.
   */
  byHand?: number;
  /** For a log, when it differs or is unavailable. */
  detail?: string;
}

/** A count of people by place; under three people a country is folded into its region. */
export interface PlaceCount {
  /** `country` or `region`. */
  kind: 'country' | 'region';
  /** Alpha-2 code, or a region id from `src/utils/regions.ts`. */
  code: string;
  count: number;
}

// ─── Credit and the public record ───────────────────────────────────────────

/** How a person asks to be named on the result. */
export type CreditChoice = 'full' | 'first' | 'country' | 'none';

/** One member's credit choice (the newest `pilot-credit` comment of theirs). */
export interface Credit {
  agent: string;
  choice: CreditChoice;
}

/** A name on the published record, exactly as the person chose. No agent id. */
export interface PublishedCredit {
  /** The name to print, or null for `country` only. */
  name: string | null;
  /** Alpha-2, or null when there is none or, for a person listed without a name, it would single them out. */
  country: string | null;
  /** A region id (`src/utils/regions.ts`) for a person listed without a name whose country is not shown; else null. */
  region: string | null;
  /** Whether they wrote or revised a draft on the ballot (else a co-signer or member). */
  wrote: boolean;
}

/** A draft's text on the published record. */
export interface PublishedText {
  /** Draft id, as on the ballot. */
  id: number;
  title: string;
  body: string;
}

/** The published record of a finished round: what a stranger may read. */
export interface PublicRecord {
  v: 1;
  ref: RecordRef;
  /** The question that was decided. */
  title: string;
  /** Its context paragraph. */
  brief: string;
  /** The community's name. */
  communityName: string;
  /** Where the two polls are. */
  ballot: BallotLink;
  /** The deciding method, as fixed before voting. */
  decides: BallotKind;
  /** When voting closed. */
  closedAt: number;
  /** When the record was published. */
  publishedAt: number;
  /** The frozen texts of the drafts on the ballot. */
  texts: PublishedText[];
  /** The names people chose. */
  credits: PublishedCredit[];
  /** Members by place, small counts folded into regions. */
  places: PlaceCount[];
  /** How many members did not wish to be listed. */
  unlisted: number;
}

/** What the public page shows: the record, the count, the checks this browser made. */
export interface PublicResult {
  record: PublicRecord;
  result: RoundResult;
  /** Per draft id: the published text matches the hash in its ballot label. */
  textMatches: Record<number, boolean>;
  recount: RecountVerdict;
}

// ─── Research (device only) ─────────────────────────────────────────────────

/** A person's research choices. All false until they say otherwise. */
export interface ResearchConsent {
  /** The consent text version they answered. */
  version: string;
  /** Share my two ballots, paired. */
  ballots: boolean;
  /** Share my survey answers. */
  survey: boolean;
  /** When they last decided; null when never asked. */
  decidedAt: number | null;
}

/** The order the two ballots are shown in, drawn once per person and round. */
export type BallotOrder = 'approval-first' | 'quadratic-first';

/** A rough length of time; exact times are never recorded. */
export type DurationBucket = 'under-30s' | '30s-2m' | '2m-5m' | 'over-5m';

/** Something the ballot screens tell the research part. Dropped without consent. */
export interface TimingEvent {
  what: 'ballot-shown' | 'ballot-done' | 'choice-changed' | 'explainer-opened' | 'review-shown' | 'sent';
  kind?: BallotKind;
}

/** The answer scales of the survey (`SCALES` in `survey.ts`); an answer is the point's number, from 1. */
export type ScaleId = 'agree5' | 'agree7' | 'effort9';

/** A survey item. The wording is draft content until the researchers approve it. */
export interface SurveyItem {
  /** Stable id, also the column name in the dataset. */
  id: string;
  /** When it is asked. */
  moment: 'after-sending' | 'after-result';
  /** `scale`: a point of `scale`. `choice`: one of `options`. `draft`: a draft on the ballot by its id, or one of `options`. */
  type: 'scale' | 'choice' | 'draft';
  /** For `scale`: which one. */
  scale?: ScaleId;
  /** The method it is about, when asked once per method. */
  about?: BallotKind;
  /** i18n key (`pilot.reflect.…`). */
  textKey: string;
  /** English wording. */
  text: string;
  /** For `choice` and `draft`: the options, each with its key and English wording. */
  options?: { value: string; textKey: string; text: string }[];
  /** For a question with a right answer: its value among `options`. The dataset scores it. */
  correct?: string;
  /** The published scale it comes from, or that it is an own item and untested. For the codebook. */
  source: string;
}

/** Answers by item id. */
export type SurveyAnswers = Record<string, number | string>;

/**
 * The research record: everything a consenting person hands over, and nothing
 * else. No name, no agent id, no commitment, salt or ballot code, no free
 * text, no demographics, no clock times (docs/PILOT.md, decisions 11 and 12).
 */
export interface ResearchRecord {
  /** 2 since the device class and the interview answer were dropped and taps gave way to returns. */
  v: 2;
  /** A random code made on the device; also typed into the researchers' own tool. */
  code: string;
  /** The round's issue id (public). */
  round: string;
  /** The consent text version agreed to. */
  consentVersion: string;
  /** The survey items' version. */
  surveyVersion: string;
  /** Interface language. */
  lang: string;
  /** Order condition: which ballot came before the other. Reading the drafts falls into the time of that one. */
  order: BallotOrder;
  /** Present only with consent to share ballots. */
  ballots?: {
    approval: number[] | null;
    quadratic: Record<number, number> | null;
    /** Rough time on each ballot. */
    time: Partial<Record<BallotKind, DurationBucket>>;
    /** Times the person went back to each ballot from the review step. Absent when the ballot was not watched. */
    returns: Partial<Record<BallotKind, number>>;
    /** Whether a choice was changed on a ballot the person came back to after seeing both. Absent as above. */
    edited: Partial<Record<BallotKind, boolean>>;
    /** Whether the quadratic explainer was opened. */
    explainerOpened: boolean;
  };
  /** Present only with consent to share survey answers. */
  survey?: SurveyAnswers;
}

// ─── Invite ─────────────────────────────────────────────────────────────────

/** What an invite link carries. Everything in it is the inviter's word, shown as such. */
export interface Invite {
  /** The node that hosts the community. */
  server: string;
  /** The host's agent id. */
  agent: string;
  /** The community contract. */
  community: string;
  /** The round's issue contract. */
  round: string;
  /** Names to show before anything can be read from the network. */
  communityName: string;
  roundTitle: string;
  inviterName: string;
  /** ISO dates, shown on the invite page. */
  joinBy: string;
  voteCloses: string;
}

// ─── The three services (real and demo implement the same shapes) ───────────

export interface RoundApi {
  /** Reads a round. Rejects when it is not a pilot round or cannot be read. */
  readRound(ref: RoundRef): Promise<Round>;
  /**
   * The pilot rounds of a community the signed-in person belongs to. An empty
   * string asks for the rounds of every community they belong to (the landing
   * page; in the demo layer, the seeded round).
   */
  listRounds(community: string): Promise<RoundSummary[]>;
  /** Organizer: creates the issue, writes `pilot_round`, lists it in the community. */
  createRound(input: NewRound): Promise<RoundRef>;
  /** Organizer: rewrites `pilot_round`. Refused once voting is open. */
  saveRoundSettings(ref: RoundRef, settings: RoundSettings): Promise<void>;
  /** How the signed-in person stands to the round's community. */
  membership(ref: RoundRef): Promise<Membership>;
  /** The link a newcomer sends a member to be let in. */
  requestLink(ref: RoundRef): string;
  /** Member: lets a person in. */
  letIn(ref: RoundRef, agent: string): Promise<void>;
  /**
   * Member: makes an invitation for one person, good for a few hours (INVITATION_HOURS), and answers its
   * key. The member's node asks for their passkey in a window of its own, so call
   * it straight from a click. The key belongs after the `#` of the invite link
   * (`invite.withInviteKey`) and nowhere else.
   */
  makePersonalInvite(ref: RoundRef): Promise<string>;
  /**
   * Joins the community, enrolls the profile and takes a ballot paper. `key`: the
   * one of a link for one person; with a good one nobody has to let them in.
   * Refused with `pilot/not-let-in` when a member has to, a key that was used or
   * is too old included: the person can then ask, as with the round's link.
   */
  joinRound(ref: RoundRef, key?: string): Promise<void>;
  /** The community's members, with whether each holds a ballot paper. */
  listMembers(ref: RoundRef): Promise<Member[]>;
  /** Every proposal on the round as a draft, revisions included (`currentDrafts` picks the live ones). */
  listDrafts(ref: RoundRef): Promise<Draft[]>;
  /** Writes a new draft; answers its id. */
  addDraft(ref: RoundRef, text: DraftText): Promise<number>;
  /** Writes a revision of the person's own draft; answers the new id. */
  reviseDraft(ref: RoundRef, draftId: number, text: DraftText): Promise<number>;
  cosign(ref: RoundRef, draftId: number): Promise<void>;
  withdrawCosign(ref: RoundRef, draftId: number): Promise<void>;
  /** The discussion thread, without the credit comments. */
  listComments(ref: RoundRef): Promise<RoundComment[]>;
  /** Refused with `pilot/writing-closed` from `joinBy` on, and once the round has a ballot, as drafts and co-signatures are. */
  addComment(ref: RoundRef, comment: NewComment): Promise<number>;
  /**
   * Records how the signed-in person wants to be named. Refused with `pilot/voting-not-closed` until voting
   * has closed, and with `pilot/already-published` once the record is there (`creditProblem`, rules.ts).
   */
  setCredit(ref: RoundRef, choice: CreditChoice): Promise<void>;
  /** Everyone's newest credit choice. */
  listCredits(ref: RoundRef): Promise<Credit[]>;
}

/** The signed-in member's ballot paper in the round's community. */
export interface PaperApi {
  /** Where their paper is. Reads their own copy of the community alone. */
  paperPlace(ref: RoundRef): Promise<PaperPlace>;
  /**
   * Takes a paper on this device: the first one, or a new one in place of the
   * one on another device, which then no longer votes in this round. Does
   * nothing when the paper is here. Call it from a click: replacing one asks
   * for their passkey. Refused with `pilot/voters-fixed` once voting has
   * opened, and with `pilot/no-more-papers` after too many.
   */
  takePaperHere(ref: RoundRef): Promise<void>;
}

export interface TwoBallotsApi {
  /**
   * Organizer: deploys the ballot, writes the roll, opens both polls, writes
   * `pilot_ballot`. `closesAt` must be the round's `voteCloses` (to a minute)
   * and, except in a dev build, at least 30 minutes ahead.
   */
  setUpTwoBallots(ref: RoundRef, setup: TwoBallotSetup): Promise<BallotLink>;
  /** The two polls' state for this device. Never throws for "no ballot yet". */
  readTwoBallots(ref: RoundRef): Promise<TwoBallotState>;
  /** Asks the boxes for their reading of both polls; call when the page shows the open vote. */
  checkBoxes(ref: RoundRef): Promise<BoxCheck>;
  /** Makes and hands in the ballots. Never throws for a failed hand-in: see `failed`. */
  sendBallots(
    ref: RoundRef,
    choices: TwoBallotChoices,
    onProgress: (progress: SendProgress) => void,
    options?: SendOptions,
  ): Promise<SendOutcome>;
  /** This device's receipts for the round. */
  myReceipts(ref: RoundRef): Promise<BallotReceipt[]>;
  /** After the close: opens ballots the boxes have not opened yet (any member may). */
  openBallots(ref: RoundRef): Promise<void>;
  /** The result under the round's rules; null until the deciding poll is counted. */
  readResult(ref: RoundRef): Promise<RoundResult | null>;
  /** Counts both polls again on this device. */
  recount(ref: RoundRef): Promise<RecountVerdict>;
}

export interface RecordApi {
  /** Organizer, after the count: publishes the record and writes `pilot_record`. */
  publishRecord(ref: RoundRef): Promise<RecordRef>;
  /** Unsigned: reads a published record. Works with no session. */
  readPublicRecord(ref: RecordRef): Promise<PublicRecord>;
  /** Unsigned: the record, the count, the text check and this browser's recount. */
  readPublicResult(ref: RecordRef): Promise<PublicResult>;
}
