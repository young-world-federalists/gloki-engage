// The record a mandate prints (PLAN.md 5.2 W1-G; council R-B rulings 3 and 6):
// how the vote ended, every option's hearts and people, the dates the issue moved
// on, how voting ended, the closing-time changes, the audit line and the line to
// quote it by. Pure: no React, no reads, no clock (npm run test:pathway).
//
// What it reads is what the issue holds: the solutions, the vote's count and
// ballots, the `vote_plan` and the `stage_log` (services/pathway/plan.ts). A vote
// from before the redesign has neither property: then the record says what it
// cannot know ("Dates not recorded.", "How many members could vote was not
// recorded …") and never fills the gap with today's numbers.
//
// It reports voters, not decisions (council plan, December 2026, decision 3): how
// many of the people who could vote voted, what they chose, and how far that
// reaches (`reachLines`), on every mandate, old or new.
//
// A members vote (`v: 2`) counts the ballots of the people on its list alone
// (services/pathway/voters.ts). Without that list there is no record to make:
// `needsVoterList` says so, and the caller waits or says it could not read it.
//
// Names: only the issue's movers (who appear in the log and the closing-time
// changes) and the winning solution's writer. Never a voter: an open ballot's
// voters are counted, never named.
import type { TFunction, TnFunction } from '../../i18n';
import type { Msg, StageLogEntry, VotePlan } from '../../types/pathway';
import { ballotsOf, legacyBallot, tallyOnBallot, type Allocations } from './ballotRule.ts';
import { closingTime, logEntryFor, type VotePlanRead } from './plan.ts';
import { whoOf, type VoteWho } from './voters.ts';
import { VOTERS, msg, msgN, msgText, type PathwayFormat } from './progressMessages.ts';
import { bareTitle } from '../../utils/bareTitle.ts';
import { isPledgeCategory, type IssueComment } from './pledges.ts';
import { shortSecondsNeeded } from './shortPath.ts';
import { plainSigns } from './solutionFields.ts';

/** A solution as the record needs it: the vote's `get_proposals`, with the solutions' contract's fields. */
export interface RecordSolution {
  id: string;
  text: string;
  /** Its writer's agent id. */
  author?: string;
  timestamp?: number | string;
  causeId?: string;
  /** "Who does what": the steps its writer listed. */
  commitments?: readonly string[];
  /** The signs its writer named. */
  metrics?: readonly string[];
  /** Old reviews (read only); their metrics join the writer's signs. */
  expertReviews?: readonly { metrics?: readonly string[] }[];
}

export interface MandateRecordInput {
  /** The issue's `vote_plan` as it counts for the issue (`votePlanFor(properties, stage)`). */
  plan: VotePlanRead;
  /** The issue's `stage_log` (`parseStageLog`). */
  log: readonly StageLogEntry[];
  /** The issue votes by secret ballot (its `secret_ballot` property is set). */
  secret: boolean;
  /** Every solution, by id. */
  solutions: Readonly<Record<string, RecordSolution>>;
  /** `get_results`: hearts per solution, as the issue's vote (or its secret poll, once counted) gives them. */
  results: Readonly<Record<string, number>>;
  /** `get_allocations`: each open ballot's credits per solution; a secret vote has one empty entry per ballot. */
  allocations: Allocations;
  /** `get_config().credits_per_voter`; null when it was not read. */
  credits: number | null;
  /** A members vote's list (`votersOf`); needed when `needsVoterList` says so. */
  voters?: readonly string[] | null;
  /** Who could vote, when the caller knows better than the plan (a demo community's own rule); null: not known. */
  who?: VoteWho | null;
  /**
   * A secret vote: how many were on its roll, read from the ballot itself. Used when no mover
   * recorded the end, as with a result that showed by itself at the close.
   */
  roll?: number | null;
  /** A secret vote: how many of its ballots were counted, and how many were opened and could not be read; null: not read. */
  counted?: number | null;
  spoiled?: number | null;
  /** The vote ended at its kept closing time with nobody ending it; false when somebody did; null: not known. */
  byItself?: boolean | null;
}

/** An open members vote is counted from the people on its list: no list, no record. */
export function needsVoterList(plan: VotePlanRead, secret: boolean): boolean {
  return !secret && whoOf(plan) === 'members';
}

/** How the vote ended. 'none': people voted and nobody gave a heart. Only 'winner' makes a mandate. */
type RecordOutcome = 'winner' | 'tied' | 'empty' | 'none';

interface RecordOption {
  id: string;
  /** The solution's words; '' when the solution could not be read. */
  text: string;
  /** Whole hearts, as the result shows them. */
  hearts: number;
  /** People who gave it at least one heart; null on a secret ballot, which does not say. */
  people: number | null;
}

interface CloseChange {
  from: string;
  to: string;
  by: string;
  at: string;
}

export interface MandateRecord {
  outcome: RecordOutcome;
  winner: RecordSolution | null;
  /** The solutions that share first place, when tied. */
  tied: RecordSolution[];
  /** What was on the ballot, most hearts first; equal hearts keep the ballot's order. */
  options: RecordOption[];
  /** The ballots the vote holds now (a members vote: those of the people on its list). */
  ballots: number;
  /** Who could vote: 'verified' for a `v: 1` plan and for no plan; null when the plan cannot be read. */
  who: VoteWho | null;
  /** A members vote: how many members there were when it started; null for any other vote. */
  listed: number | null;
  /** A members vote: how many of them had joined in the 7 days before; null when not known. */
  recent: number | null;
  /** n: who voted, as recorded when the vote ended, else the ballots held. */
  voters: number;
  /** A secret vote: the ballots its result rests on; null for an open vote, or when not read. */
  counted: number | null;
  /** A secret vote: ballots opened that could not be read as one, so count for nothing; null as above. */
  spoiled: number | null;
  /** v: who could vote, as recorded when the vote ended (a secret vote's roll); null when not recorded. */
  eligible: number | null;
  /**
   * An open vote of verified members whose end nobody recorded (its result shows by itself): how many could
   * vote when it started, from its plan. Members verified since could vote too, so it is never `eligible`,
   * and never "{n} of {v}". Null for any other vote, or when not recorded.
   */
  couldVoteAtStart: number | null;
  /** Ballots from accounts that were not verified members when the vote ended; null when not recorded. */
  nonVerifiedBallots: number | null;
  /** Ballots that gave hearts off the ballot; null when the vote has no such rule or it is not known. */
  offBallotBallots: number | null;
  /** A members vote: ballots from people who were not on its list, which are not counted. Null for any other vote, or when not known. */
  notOnListBallots: number | null;
  /** The log's entry for the move to Mandate: when and by whom the vote ended. */
  ending: StageLogEntry | null;
  /** Nobody ended the vote: it closed at its kept closing time (`closesAt`), and its result shows by itself. */
  byItself: boolean;
  /** The issue's moves, in order, as the movers' apps recorded them. */
  moves: StageLogEntry[];
  plan: VotePlan | null;
  /** The vote's closing time as it stood at the end; null when none was set. */
  closesAt: string | null;
  /** Later closing times of a fixed close, each from the one before. */
  closeChanges: CloseChange[];
  secret: boolean;
}

const ms = (time: string): number => Date.parse(time);

/**
 * A fixed close's changes that hold, as `plan.ts` reads them (`closingTime`): each later than
 * the close before it and made before that close had passed. With the time each one replaced.
 */
function heldChanges(plan: VotePlan): CloseChange[] {
  if (plan.rules.close !== 'fixed' || plan.mode !== 'open' || !plan.closesAt) return [];
  const out: CloseChange[] = [];
  let close = plan.closesAt;
  for (const change of plan.changes) {
    if (ms(change.at) < ms(close) && ms(change.closesAt) > ms(close)) {
      out.push({ from: close, to: change.closesAt, by: change.by, at: change.at });
      close = change.closesAt;
    }
  }
  return out;
}

const hasHeart = (credits: unknown): boolean => typeof credits === 'number' && credits > 0;

/** The record of an issue's vote. */
export function mandateRecord(input: MandateRecordInput): MandateRecord {
  const plan = input.plan.kind === 'plan' ? input.plan.plan : null;
  const members = plan?.v === 2 ? plan : null;
  if (needsVoterList(input.plan, input.secret) && !input.voters) throw new Error('A members vote is counted from its voter list');
  const list = members && !input.secret ? (input.voters ?? []) : null;
  // The ballots that count: every one, except in a members vote, where those of the list do.
  const allocations = list ? ballotsOf(input.allocations, list) : input.allocations;
  const ballots = Object.keys(allocations).length;

  // The count. A planned open vote counts hearts for its ballot only; a secret one counts its poll,
  // which was made from that ballot; an older vote counts as it always did.
  let totals: Record<string, number>;
  let offBallot: number | null = null;
  let notOnList: number | null = null;
  if (plan && !input.secret) {
    const tally = tallyOnBallot(input.allocations, plan.ballot, list ?? undefined);
    totals = tally.totals;
    offBallot = tally.offBallotBallots;
    if (list) notOnList = tally.notOnListBallots;
  } else if (plan) {
    const on = new Set(plan.ballot);
    totals = Object.fromEntries(Object.entries(input.results).filter(([id]) => on.has(id)));
  } else {
    totals = { ...input.results };
  }

  // What was on the ballot.
  let ids: string[];
  if (plan) {
    ids = [...plan.ballot];
  } else {
    const shown = input.secret && Object.keys(input.results).length > 0
      ? Object.keys(input.results)
      : legacyBallot({
        voteSolutions: Object.fromEntries(Object.values(input.solutions).map((s) => [s.id, { id: s.id, timestamp: s.timestamp ?? 0 }])),
        boardSolutions: input.solutions,
      }).ballot;
    ids = [...shown];
  }
  // Hearts are never hidden: a solution that has some is listed, on the ballot or not.
  for (const [id, hearts] of Object.entries(totals)) if (hearts > 0 && !ids.includes(id)) ids.push(id);

  const people = (id: string): number | null =>
    input.secret ? null : Object.values(allocations).filter((given) => hasHeart(given?.[id])).length;
  const order = new Map(ids.map((id, i) => [id, i]));
  const options: RecordOption[] = ids
    .map((id) => ({ id, text: input.solutions[id]?.text ?? '', hearts: Math.round(totals[id] ?? 0), people: people(id) }))
    .sort((a, b) => (totals[b.id] ?? 0) - (totals[a.id] ?? 0) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

  // The outcome: two solutions sharing the most hearts is a tie, never a winner picked by the sort.
  const ranked = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  const top = ranked[0]?.[1] ?? 0;
  const solution = (id: string): RecordSolution => input.solutions[id] ?? { id, text: '' };
  let outcome: RecordOutcome;
  let winner: RecordSolution | null = null;
  let tied: RecordSolution[] = [];
  if (!(top > 0)) outcome = ballots === 0 ? 'empty' : 'none';
  else if (ranked.length > 1 && ranked[1][1] === top) {
    outcome = 'tied';
    tied = ranked.filter(([, n]) => n === top).map(([id]) => solution(id));
  } else {
    outcome = 'winner';
    winner = solution(ranked[0][0]);
  }

  const ending = logEntryFor(input.log, 'mandate');
  const who = input.who !== undefined ? input.who : whoOf(input.plan);
  const kept = !!plan && (plan.mode === 'secret' || plan.rules.close === 'fixed') && closingTime(plan) !== null;
  return {
    outcome,
    winner,
    tied,
    options,
    ballots,
    voters: ending?.voters ?? ballots,
    counted: input.secret ? (input.counted ?? null) : null,
    spoiled: input.secret ? (input.spoiled ?? null) : null,
    // An open members vote's plan holds how many could vote: it needs no record of the end.
    // A secret vote's roll is on its ballot, so a result that showed by itself still knows it.
    eligible: ending?.eligible ?? (input.secret ? (input.roll ?? null) : members ? members.listed : null),
    couldVoteAtStart: who === 'verified' && !input.secret && ending?.eligible === undefined && plan?.v === 1 ? (plan.couldVote ?? null) : null,
    who,
    listed: members?.listed ?? null,
    recent: members?.recent ?? null,
    nonVerifiedBallots: ending?.nonVerifiedBallots ?? null,
    offBallotBallots: offBallot ?? ending?.offBallotBallots ?? null,
    notOnListBallots: notOnList ?? (members ? ending?.notOnListBallots ?? null : null),
    ending,
    byItself: !ending && kept && input.byItself !== false,
    moves: [...input.log],
    plan,
    closesAt: plan ? closingTime(plan) : null,
    closeChanges: plan ? heldChanges(plan) : [],
    secret: input.secret,
  };
}

// ---------------------------------------------------------------------------
// The record's sentences: `pathway.mandate.*` and `council.a.*`. French and Swahili are in
// src/i18n/pathway/{fr,sw}.mandate.ts and src/i18n/council/{fr,sw}.a.ts.

/** What the sentences need beside the record. */
export interface RecordWords {
  /** The community's name. */
  community: string;
  /** The issue's title. */
  title: string;
  /** The mandate's address, to quote it by. */
  link: string;
  fmt: PathwayFormat;
  /** A day with its year, for a line that is read on its own later. */
  fullDay: (iso: string) => string;
  /** A mover's name (never an id). */
  name: (id: string) => string;
}

/** The solutions' words in a sentence: “A”, “B” and “C”. */
const quoted = (solutions: readonly RecordSolution[], fmt: PathwayFormat): string =>
  fmt.list(solutions.map((s) => fmt.quote(bareTitle(s.text))));

const ELIGIBLE_UNRECORDED = (): Msg =>
  msg('pathway.mandate.eligibleUnrecorded', 'How many members could vote was not recorded when the vote ended.');

/** The first line of a result: how many of the people who could vote voted. */
export function votedLines(rec: MandateRecord, w: RecordWords): Msg[] {
  const n = rec.voters;
  const { community } = w;
  if (rec.eligible === null) {
    return [
      msgN('council.a.votedUnrecorded', n, {
        one: '{n} person voted in {community}.',
        other: '{n} people voted in {community}.',
      }, { n, community }),
      rec.couldVoteAtStart !== null
        ? msg('council.v.verifiedAtStart', 'Only verified members could vote: {v} when the vote started.', { v: rec.couldVoteAtStart })
        : ELIGIBLE_UNRECORDED(),
    ];
  }
  const v = rec.eligible;
  return [
    rec.who === 'verified'
      ? msgN('council.a.votedVerified', v, {
        one: '{n} of the {v} verified member who could vote in {community} voted.',
        other: '{n} of the {v} verified members who could vote in {community} voted.',
      }, { n, v, community })
      : msgN('council.a.votedMembers', v, {
        one: '{n} of the {v} member who could vote in {community} voted.',
        other: '{n} of the {v} members who could vote in {community} voted.',
      }, { n, v, community }),
  ];
}

/** Who could vote, from the record alone. */
function whoCouldVote(rec: MandateRecord, community: string): Msg {
  const v = rec.eligible;
  if (v !== null && rec.who === 'verified') {
    return msgN('council.a.reachWhoVerified', v, {
      one: 'Who could vote: {v} verified member of {community}.',
      other: 'Who could vote: {v} verified members of {community}.',
    }, { v, community });
  }
  if (v !== null && rec.who === 'members' && rec.listed !== null) {
    // A secret vote's voter list holds only the members who had a ballot paper when it was set up.
    return rec.secret && v < rec.listed
      ? msg('council.v.reachWhoPapers', 'Who could vote: {v} of the {m} people who were members of {community} when the vote started, the ones with a ballot paper. A member let each of them in.', { v, m: rec.listed, community })
      : msgN('council.v.reachWhoMembers', v, {
        one: 'Who could vote: the {v} person who was a member of {community} when the vote started.',
        other: 'Who could vote: the {v} people who were members of {community} when the vote started. A member let each of them in.',
      }, { v, community });
  }
  if (rec.couldVoteAtStart !== null) {
    return msg('council.v.reachWhoAtStart', 'Who could vote: verified members of {community}, {v} when the vote started.', { v: rec.couldVoteAtStart, community });
  }
  return msg('council.a.reachWhoUnknown', 'Who could vote: not recorded.');
}

/**
 * A secret vote whose ballots were not all counted: how many the result rests on, and what became of the
 * others. Nothing when every ballot was counted, or when that is not known.
 */
function countedLines(rec: MandateRecord): Msg[] {
  const { counted, ballots: cast } = rec;
  if (counted === null || counted >= cast) return [];
  const spoiled = rec.spoiled ?? 0;
  const unopened = cast - counted - spoiled;
  return [
    msg('council.v.countedSome', 'Ballots counted: {counted} of {cast}. The result rests on these alone.', { counted, cast }),
    ...(unopened > 0 ? [msg('council.v.countedUnopened', 'Ballots not opened in time: {n}.', { n: unopened })] : []),
    ...(spoiled > 0 ? [msg('council.v.countedSpoiled', 'Ballots that could not be read, so they count for nothing: {n}.', { n: spoiled })] : []),
  ];
}

/** Whether the ballots carry names. */
function openOrSecret(rec: MandateRecord): Msg {
  return rec.secret
    ? msg('council.a.reachSecret', 'Secret vote: ballots carry no name.')
    : msg('council.a.reachOpen', 'Open vote: anyone who can read this issue can see who voted for what.');
}

/** A members vote: how many had joined in the 7 days before it; nothing when none had, or it is not known. */
function recentLines(rec: MandateRecord): Msg[] {
  const k = rec.recent;
  if (rec.who !== 'members' || rec.listed === null || k === null || k <= 0) return [];
  // `recent` was counted among the members at the start: in a secret vote not all of them may be on its list.
  return [rec.eligible === rec.listed
    ? msgN('council.a.reachRecent', k, {
      one: '{k} of the people who could vote joined in the 7 days before the vote started.',
      other: '{k} of the people who could vote joined in the 7 days before the vote started.',
    }, { k })
    : msgN('council.a.reachRecentListed', k, {
      one: '{k} of the {m} people who were members when the vote started had joined in the 7 days before.',
      other: '{k} of the {m} people who were members when the vote started had joined in the 7 days before.',
    }, { k, m: rec.listed })];
}

/**
 * How many of the people who could vote are verified (Eston, 27 Dec 2026: say what Gloki knows
 * about each voter being one real person, not only what it has not checked). A members vote:
 * `verified` counts the verified people among the members on its list, as this device reads the
 * verification list now; null (not known, or not read) says nothing. A vote of verified members
 * says what verified means.
 */
function verifiedLines(rec: MandateRecord, verified: number | null | undefined): Msg[] {
  if (rec.who === 'verified' && (rec.eligible !== null || rec.couldVoteAtStart !== null)) {
    return [msg('council.v.verifiedMeans', 'Verified means that people who know them vouched that they are real.')];
  }
  const m = rec.listed;
  if (rec.who !== 'members' || m === null || m <= 0 || typeof verified !== 'number' || verified < 0 || verified > m) return [];
  // A secret vote whose roll is shorter than the list: the count is of the members at the start.
  if (rec.secret && rec.eligible !== null && rec.eligible < m) {
    return [msgN('council.v.verifiedOfMembers', m, {
      one: 'Verified: {k} of the {m} member when the vote started. People who know them vouched that they are real.',
      other: 'Verified: {k} of the {m} members when the vote started. People who know them vouched that they are real.',
    }, { k: verified, m })];
  }
  if (verified === m) {
    return [msgN('council.v.verifiedAll', m, {
      one: 'Verified: the one person who could vote. People who know them vouched that they are real.',
      other: 'Verified: all {m} people who could vote. People who know them vouched that they are real.',
    }, { m })];
  }
  if (verified === 0) {
    return [msgN('council.v.verifiedNone', m, {
      one: 'Verified: not yet. The one person who could vote came in on a member\'s word.',
      other: 'Verified: none of the {m} people who could vote yet. Each came in on a member\'s word.',
    }, { m })];
  }
  return [msgN('council.v.verifiedSome', m, {
    one: 'Verified: {k} of the {m} person who could vote. People who know them vouched that they are real. The others came in on a member\'s word.',
    other: 'Verified: {k} of the {m} people who could vote. People who know them vouched that they are real. The others came in on a member\'s word.',
  }, { k: verified, m })];
}

/**
 * "How far this result reaches": who could vote, how many are verified, who voted, how, and that it
 * is not binding. That the software is not audited is said once, at the foot of the result
 * (`council.a.earlyNote`), not in this box (Eston, 27 Dec 2026).
 */
export function reachLines(rec: MandateRecord, w: Pick<RecordWords, 'community'> & { verified?: number | null }): Msg[] {
  return [
    whoCouldVote(rec, w.community),
    ...verifiedLines(rec, w.verified),
    msg('council.a.reachVoted', 'Who voted: {n}.', { n: rec.voters }),
    ...countedLines(rec),
    openOrSecret(rec),
    ...recentLines(rec),
    msg('council.a.reachBinding', 'Not binding: it speaks for the people who voted.'),
  ];
}

/** Who took part before the vote. Null: not known, never a guess and never today's number. */
export interface TookPart {
  /** People who agreed that the problem matters, without the starter. */
  agreed: number | null;
  /** How many members there were when the issue left Problem, as recorded then. */
  members: number | null;
  /** How many had to agree before solutions could open: a short issue whose member count was recorded; else null. */
  needed: number | null;
  /** People who agreed and are not on the member list now, left out of `agreed`; 0 while the list is not known. */
  notMembers: number;
  /** Causes named: not deleted, and no pledges. */
  causes: number | null;
  /** The people who wrote them. */
  causePeople: number | null;
}

export interface TookPartInput {
  /** Everyone whose answer to the problem is 'up'; null when it could not be read. */
  seconders: readonly string[] | null;
  /** The issue's starter; '' while not known. */
  starter: string;
  log: readonly StageLogEntry[];
  /** The community's members now; null while not known, and then everyone who agreed counts. */
  memberIds: readonly string[] | null;
  /** The issue follows the short pathway. */
  short: boolean;
  /** Every comment of the issue; null when they could not be read. */
  comments: readonly IssueComment[] | null;
}

/** How many different accounts: ids compare without case. */
const accounts = (ids: readonly string[]): Set<string> => new Set(ids.filter(Boolean).map((id) => id.toLowerCase()));

/** What the issue holds about who took part before the vote. */
export function tookPartOf({ seconders, starter, log, memberIds, short, comments }: TookPartInput): TookPart {
  let agreed: number | null = null;
  let notMembers = 0;
  // Without the starter's id the number could include the starter.
  if (seconders && starter) {
    const who = accounts(seconders);
    who.delete(starter.toLowerCase());
    // Anyone may answer in an open community. No community has an empty list: that is one not read.
    const list = memberIds?.length ? accounts(memberIds) : null;
    agreed = list ? [...who].filter((id) => list.has(id)).length : who.size;
    notMembers = who.size - agreed;
  }
  // The move out of Problem carries the count. A short issue normally logs that move as
  // `proposals`: it has a `discussion` entry only when its opening stopped halfway.
  // Finishing it writes a second entry without the count: the first that has one is the one.
  const members = log.find((e) => (e.stage === 'discussion' || e.stage === 'proposals') && e.members !== undefined)?.members ?? null;
  const causes = comments?.filter((c) => !c.parentId && !c.deleted && c.category !== 'ready' && !isPledgeCategory(c.category)) ?? null;
  return {
    agreed,
    members,
    needed: short && members !== null ? shortSecondsNeeded(members) || null : null,
    notMembers,
    causes: causes ? causes.length : null,
    causePeople: causes ? accounts(causes.map((c) => c.author)).size : null,
  };
}

/**
 * `{b}` and `{e}` stand around the words of a sentence that carry its fact (a count): the page sets them
 * in bold (components/mandate/factText.tsx). Anywhere else they are nothing.
 */
const PLAIN = { b: '', e: '' };

function agreedLine({ agreed: n, members: m, needed: k }: TookPart): Msg {
  if (n === null) return msg('council.r.who.agreedUnread', 'How many people said the problem matters could not be read.');
  // More people than members (someone left, or was never one): "of the members" would be false.
  if (m !== null && n <= m) {
    // Only a community of two needs just one.
    if (k === 1) return msg('council.r.who.agreedOfNeededOne', '{b}{n} of {m} members{e} said the problem matters (1 was needed).', { ...PLAIN, n, m });
    if (k !== null) {
      return msgN('council.r.who.agreedOfNeeded', n, {
        one: '{b}{n} of {m} members{e} said the problem matters ({k} were needed).',
        other: '{b}{n} of {m} members{e} said the problem matters ({k} were needed).',
      }, { ...PLAIN, n, m, k });
    }
    return msgN('council.r.who.agreedOf', n, {
      one: '{b}{n} of {m} members{e} said the problem matters.',
      other: '{b}{n} of {m} members{e} said the problem matters.',
    }, { ...PLAIN, n, m });
  }
  return msgN('council.r.who.agreed', n, {
    one: '{b}{n} person{e} said the problem matters.',
    other: '{b}{n} people{e} said the problem matters.',
  }, { ...PLAIN, n });
}

/** What the count of people who agreed leaves out or cannot say. */
function agreedNotes({ agreed: n, members: m, notMembers }: TookPart): Msg[] {
  if (n === null) return [];
  return [
    msg('council.r.who.starterOut', 'The starter is not counted among those who said the problem matters.'),
    ...(notMembers > 0
      ? [msg('council.r.who.notMembers', 'Also said so, but not on the member list now, so not counted: {n}.', { n: notMembers })]
      : []),
    ...(m === null
      ? [msg('council.r.who.membersUnrecorded', 'How many members there were then was not recorded.')]
      : n > m ? [msg('council.r.who.membersThen', 'Members when the issue moved on: {m}.', { m })] : []),
  ];
}

function causesLine({ causes: c, causePeople: n }: TookPart): Msg {
  if (c === null || n === null) return msg('council.r.who.causesUnread', 'The causes could not be read.');
  if (c === 0) return msg('council.r.who.causesNone', 'No causes were named.');
  return msgN('council.r.who.causes', n, {
    one: 'Causes named: {c}, by {n} person.',
    other: 'Causes named: {c}, by {n} people.',
  }, { c, n });
}

/** How many of those who could vote did, short: the page has named the community. */
function votedShort(rec: MandateRecord): Msg {
  const n = rec.voters;
  const v = rec.eligible;
  if (rec.couldVoteAtStart !== null) {
    return msgN('council.v.whoVotedStart', n, {
      one: '{b}{n} person{e} voted. Verified members when the vote started: {v}.',
      other: '{b}{n} people{e} voted. Verified members when the vote started: {v}.',
    }, { ...PLAIN, n, v: rec.couldVoteAtStart });
  }
  if (v === null) {
    return msgN('council.r.who.votedUnrecorded', n, {
      one: '{b}{n} person{e} voted. How many could was not recorded.',
      other: '{b}{n} people{e} voted. How many could was not recorded.',
    }, { ...PLAIN, n });
  }
  return rec.who === 'verified'
    ? msgN('council.r.who.votedVerified', n, {
      one: '{b}{n} of {v}{e} verified members who could vote voted.',
      other: '{b}{n} of {v}{e} verified members who could vote voted.',
    }, { ...PLAIN, n, v })
    : msgN('council.r.who.voted', n, {
      one: '{b}{n} of {v}{e} who could vote voted.',
      other: '{b}{n} of {v}{e} who could vote voted.',
    }, { ...PLAIN, n, v });
}

/**
 * "Who took part": who said the problem matters, who voted, how many of them are verified (a members
 * vote, when this device knows), how the vote was held, and what the result is not. Every count as the issue holds it, or that it was not recorded.
 */
export function tookPartLines(rec: MandateRecord, took: TookPart, verified?: number | null): Msg[] {
  return [
    agreedLine(took),
    votedShort(rec),
    ...countedLines(rec),
    // "verified members" is already in the line above for a vote of verified members.
    ...(rec.who === 'members' ? verifiedLines(rec, verified) : []),
    openOrSecret(rec),
    // That the software is not audited stands once, at the foot of the result (Eston, 27 Dec 2026: not in bold up here).
    msg('council.v.binds', 'It binds no one. Pledges bind no one either.'),
  ];
}

/** The rest, for "How the vote went": what the counts leave out, the causes, and a members vote's list. */
export function tookPartMore(rec: MandateRecord, took: TookPart, w: Pick<RecordWords, 'community'>): Msg[] {
  return [
    ...agreedNotes(took),
    causesLine(took),
    // Any other vote's line would say again what `votedShort` said.
    ...(rec.who === 'members' && rec.listed !== null ? [whoCouldVote(rec, w.community)] : []),
    ...recentLines(rec),
  ];
}

/** The decision row of a vote with no winner. Null when there is a winner. */
export function noWinnerLine(rec: MandateRecord, fmt: PathwayFormat): Msg | null {
  switch (rec.outcome) {
    case 'tied':
      return msg('pathway.mandate.tiedBetween', 'The vote was tied between {solutions}, so no solution won.', { solutions: quoted(rec.tied, fmt) });
    case 'empty':
      return msg('pathway.mandate.nobodyVoted', 'Nobody voted, so there is no result.');
    case 'none':
      return msg('pathway.mandate.recapNoWinner', 'No solution won, so there is nothing to act on.');
    default:
      return null;
  }
}

/** The method: equal points for everyone, hearts that cost more the more of them one solution gets. */
export function methodLine(credits: number | null): Msg {
  return credits !== null && credits > 0
    ? msg('pathway.mandate.method', 'Each voter had {points} points to give as hearts; more hearts on one solution cost more.', { points: credits })
    : msg('pathway.mandate.methodSame', 'Each voter had the same number of points to give as hearts; more hearts on one solution cost more.');
}

/** One option of the result: its words, its hearts and (open votes) its people, as parts of one sentence. */
export interface OptionLine {
  id: string;
  text: string;
  hearts: Msg;
  people: Msg | null;
}

export function optionLines(rec: MandateRecord): OptionLine[] {
  return rec.options.map((o) => ({
    id: o.id,
    text: o.text,
    hearts: msgN('pathway.mandate.hearts', o.hearts, { one: '{n} heart', other: '{n} hearts' }, { n: o.hearts }),
    people: o.people === null
      ? null
      : msgN('pathway.mandate.people', o.people, { one: '{n} person', other: '{n} people' }, { n: o.people }),
  }));
}

/** An option as one sentence: “{text}”: {hearts} from {people}. */
export function optionText(t: TFunction, tn: TnFunction, line: OptionLine, fmt: PathwayFormat): string {
  const text = fmt.quote(bareTitle(line.text) || t('pathway.mandate.unreadSolution', 'a solution this app could not read'));
  const hearts = msgText(t, tn, line.hearts);
  return line.people
    ? t('pathway.mandate.option', '{text}: {hearts} from {people}.', { text, hearts, people: msgText(t, tn, line.people) })
    : t('pathway.mandate.optionSecret', '{text}: {hearts}.', { text, hearts });
}

/** Said once under a secret vote's options. */
export const SECRET_PEOPLE = (): Msg =>
  msg('pathway.mandate.secretPeople', 'A secret ballot does not show how many people gave hearts to each solution.');

/** How many people agree with the result: a plain count, each person once. */
export const AGREES = (n: number): Msg =>
  msgN('council.r.agree.count', n, {
    one: '{b}{n} person{e} agrees with the result',
    other: '{b}{n} people{e} agree with the result',
  }, { ...PLAIN, n });

/** The rule under the count. */
export const AGREE_RULE = (): Msg => msg('council.r.agree.rule', 'Agreeing is not a promise.');

/** A country is named from this many people on: in a small group a country can be a person. */
const COUNTRY_MIN = 3;
/** People whose profile names no country (the contract writes this for them). */
const NO_COUNTRY = 'OTHER';

/** The people who agree, by country, most first: a country with fewer than three is only in `others`. */
export function agreesByCountry(byCountry: Readonly<Record<string, number>>): { named: [string, number][]; others: number } {
  const named = Object.entries(byCountry)
    .filter(([country, n]) => country !== NO_COUNTRY && n >= COUNTRY_MIN)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  const all = Object.values(byCountry).reduce((sum, n) => sum + n, 0);
  return { named, others: all - named.reduce((sum, [, n]) => sum + n, 0) };
}

/** When the issue moved from step to step, as the movers' apps recorded it; or that it was not recorded. */
export function dateLines(rec: MandateRecord, w: RecordWords): Msg[] {
  if (rec.moves.length === 0) return [msg('pathway.mandate.datesNone', 'Dates not recorded.')];
  // A short issue's solutions can open in two moves (`discussion`, then `proposals`): one step, said once, by whoever opened it.
  const moves = rec.moves.filter((e, i) => i === 0 || w.fmt.stage(e.stage) !== w.fmt.stage(rec.moves[i - 1].stage));
  return [
    ...moves.map((e) =>
      msg('pathway.mandate.moved', 'Moved to {stage} on {date} by {name}.', { stage: w.fmt.stage(e.stage), date: w.fmt.day(e.at), name: w.name(e.by) })),
    msg('pathway.mandate.datesSource', 'Dates as recorded by the app of the person who moved the issue on.'),
  ];
}

/** How voting ended, and what happened to its closing time. */
export function endingLines(rec: MandateRecord, w: RecordWords): Msg[] {
  const { fmt } = w;
  const out: Msg[] = [];
  const end = rec.ending;
  if (rec.byItself && rec.closesAt) {
    // "As set when it started" only where the plan says so: a secret vote's time could be set anew until its set-up.
    out.push(rec.closeChanges.length > 0 || rec.secret
      ? msg('council.v.endedKept', 'Voting closed {date}, at its closing time.', { date: fmt.time(rec.closesAt) })
      : msg('pathway.mandate.endedAtClose', 'Voting closed {date}, as set when it started.', { date: fmt.time(rec.closesAt) }));
  } else if (!end?.ended) {
    out.push(msg('pathway.mandate.endedUnrecorded', 'How the vote ended was not recorded.'));
  } else if (end.ended === 'atClose') {
    out.push(msg('pathway.mandate.endedAtClose', 'Voting closed {date}, as set when it started.', { date: fmt.time(rec.closesAt ?? end.at) }));
  } else if (end.ended === 'allVoted') {
    out.push(msg('pathway.mandate.endedAllVoted', 'Ended on {date}, when everyone who could vote had voted.', { date: fmt.time(end.at) }));
  } else if (rec.closesAt) {
    out.push(msg('pathway.mandate.endedByMoverPlanned', 'Ended by {name} on {date}. It was planned to close {planned}.', {
      name: w.name(end.by),
      date: fmt.time(end.at),
      planned: fmt.time(rec.closesAt),
    }));
  } else {
    out.push(msg('pathway.mandate.endedByMoverNoClose', 'Ended by {name} on {date}. No closing time was set.', { name: w.name(end.by), date: fmt.time(end.at) }));
  }
  if (rec.plan?.rules.close === 'fixed' && rec.closesAt) {
    out.push(msg('pathway.mandate.closeKept', 'The closing time was kept by the Gloki app.'));
  }
  for (const c of rec.closeChanges) {
    out.push(msg('pathway.mandate.closeMoved', 'The closing time was moved from {from} to {to} by {name}.', {
      from: fmt.time(c.from),
      to: fmt.time(c.to),
      name: w.name(c.by),
    }));
  }
  return out;
}

/** Whose ballots were counted, from the record; and hearts given off the ballot. */
export function auditLines(rec: MandateRecord, w: RecordWords): Msg[] {
  // A secret vote counted in part: only what was counted is said to be.
  const n = rec.counted ?? rec.voters;
  const outside = rec.notOnListBallots ?? 0;
  if (n === 0) return outside > 0 ? [VOTERS.notOnList(outside)] : [];
  const out: Msg[] = [];
  const k = rec.nonVerifiedBallots;
  if (rec.who === 'members') {
    out.push(msgN('council.a.auditMembers', n, {
      one: 'The one counted ballot came from a person on the voter list.',
      other: 'All {n} counted ballots came from people on the voter list.',
    }, { n }));
    if (outside > 0) out.push(VOTERS.notOnList(outside));
  } else if (k === null) {
    out.push(msg('pathway.mandate.auditUnrecorded', 'Whether every ballot came from a verified member was not recorded when the vote ended.'));
  } else if (k === 0) {
    out.push(msgN('pathway.mandate.auditAll', n, {
      one: 'The one ballot came from a verified member of {community}.',
      other: 'All {n} ballots came from verified members of {community}.',
    }, { n, community: w.community }));
  } else {
    out.push(msgN('pathway.mandate.auditSome', n, {
      one: '{k} of the {n} ballot came from an account that was not a verified member when the vote ended. It is counted as the record holds it.',
      other: '{k} of the {n} ballots came from accounts that were not verified members when the vote ended. They are counted as the record holds them.',
    }, { k, n }));
  }
  const j = rec.offBallotBallots;
  if (j !== null && j > 0) {
    out.push(msgN('pathway.mandate.offBallot', j, {
      one: '{n} ballot gave hearts to solutions that were not on the ballot. Those hearts are not counted.',
      other: '{n} ballots gave hearts to solutions that were not on the ballot. Those hearts are not counted.',
    }, { n: j }));
  }
  return out;
}

/**
 * The line to quote a result by, which may be read alone and long after: the date has its year. In a
 * community anyone may read it names the issue and the winning solution; a members-only community's
 * names neither, like the message its members share (services/pathway/messages.ts). `membersOnly`
 * null: not known, so as members-only.
 */
export function quoteText(t: TFunction, rec: MandateRecord, w: RecordWords, membersOnly: boolean | null): string {
  const n = rec.voters;
  const v = rec.eligible;
  const open = membersOnly === false;
  const winner = rec.winner ? bareTitle(rec.winner.text) : '';
  const facts = [
    w.community,
    open ? w.fmt.quote(bareTitle(w.title)) : '',
    open && winner ? t('council.a.quote.winner', 'most hearts: {solution}', { solution: w.fmt.quote(winner) }) : '',
    rec.ending ? w.fullDay(rec.ending.at) : rec.byItself && rec.closesAt ? w.fullDay(rec.closesAt) : '',
    rec.secret ? t('council.a.quote.secret', 'secret vote') : t('council.a.quote.open', 'open vote'),
    v === null ? t('council.a.quote.voted', '{n} voted', { n }) : t('council.a.quote.votedOf', '{n} of {v} voted', { n, v }),
    rec.counted !== null && rec.counted < rec.ballots ? t('council.v.quoteCounted', '{counted} of {cast} ballots counted', { counted: rec.counted, cast: rec.ballots }) : '',
    t('council.a.quote.limits', 'not audited, not binding'),
  ];
  return t('council.a.quote.line', 'To quote this result: {facts}. {link}', { facts: facts.filter(Boolean).join(', '), link: w.link });
}

/**
 * "How we will know it worked": the winning solution's own signs, then any old review's, once each.
 * Its starting figure (`now: `) is no sign: `solutionCount` reads it.
 */
export function signsOf(solution: RecordSolution | null): string[] {
  if (!solution) return [];
  return [...new Set([solution.metrics, ...(solution.expertReviews ?? []).map((r) => r.metrics)].flatMap(plainSigns))];
}
