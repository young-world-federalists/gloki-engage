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
// Names: only the issue's movers (who appear in the log and the closing-time
// changes) and the winning solution's writer. Never a voter: an open ballot's
// voters are counted, never named.
import type { TFunction, TnFunction } from '../../i18n';
import type { Msg, StageLogEntry, VotePlanV1 } from '../../types/pathway';
import { legacyBallot, tallyOnBallot, type Allocations } from './ballotRule.ts';
import { closingTime, logEntryFor, type VotePlanRead } from './plan.ts';
import { msg, msgN, msgText, type PathwayFormat } from './progressMessages.ts';
import { bareTitle } from '../../utils/bareTitle.ts';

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
}

/** How the vote ended. 'none': people voted and nobody gave a heart. Only 'winner' makes a mandate. */
export type RecordOutcome = 'winner' | 'tied' | 'empty' | 'none';

export interface RecordOption {
  id: string;
  /** The solution's words; '' when the solution could not be read. */
  text: string;
  /** Whole hearts, as the result shows them. */
  hearts: number;
  /** People who gave it at least one heart; null on a secret ballot, which does not say. */
  people: number | null;
}

export interface CloseChange {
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
  /** The ballots the vote holds now. */
  ballots: number;
  /** n: who voted, as recorded when the vote ended, else the ballots held. */
  voters: number;
  /** v: who could vote, as recorded when the vote ended (a secret vote's roll); null when not recorded. */
  eligible: number | null;
  /** Ballots from accounts that were not verified members when the vote ended; null when not recorded. */
  nonVerifiedBallots: number | null;
  /** Ballots that gave hearts off the ballot; null when the vote has no such rule or it is not known. */
  offBallotBallots: number | null;
  /** The log's entry for the move to Mandate: when and by whom the vote ended. */
  ending: StageLogEntry | null;
  /** The issue's moves, in order, as the movers' apps recorded them. */
  moves: StageLogEntry[];
  plan: VotePlanV1 | null;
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
function heldChanges(plan: VotePlanV1): CloseChange[] {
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
  const ballots = Object.keys(input.allocations).length;

  // The count. A planned open vote counts hearts for its ballot only; a secret one counts its poll,
  // which was made from that ballot; an older vote counts as it always did.
  let totals: Record<string, number>;
  let offBallot: number | null = null;
  if (plan && !input.secret) {
    const tally = tallyOnBallot(input.allocations, plan.ballot);
    totals = tally.totals;
    offBallot = tally.offBallotBallots;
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
    input.secret ? null : Object.values(input.allocations).filter((given) => hasHeart(given?.[id])).length;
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
  return {
    outcome,
    winner,
    tied,
    options,
    ballots,
    voters: ending?.voters ?? ballots,
    eligible: ending?.eligible ?? null,
    nonVerifiedBallots: ending?.nonVerifiedBallots ?? null,
    offBallotBallots: offBallot ?? ending?.offBallotBallots ?? null,
    ending,
    moves: [...input.log],
    plan,
    closesAt: plan ? closingTime(plan) : null,
    closeChanges: plan ? heldChanges(plan) : [],
    secret: input.secret,
  };
}

// ---------------------------------------------------------------------------
// The record's sentences: `pathway.mandate.*`. French and Swahili are in
// src/i18n/pathway/{fr,sw}.mandate.ts.

/** What the sentences need beside the record. */
export interface RecordWords {
  /** The community's name. */
  community: string;
  /** How many members the community has now; null when not known. */
  members: number | null;
  /** The issue's title. */
  title: string;
  /** The mandate's address, to quote it by. */
  link: string;
  fmt: PathwayFormat;
  /** A mover's name (never an id). */
  name: (id: string) => string;
}

/** The solutions' words in a sentence: “A”, “B” and “C”. */
const quoted = (solutions: readonly RecordSolution[], fmt: PathwayFormat): string =>
  fmt.list(solutions.map((s) => fmt.quote(bareTitle(s.text))));

const NOT_BINDING = (): Msg => msg('pathway.mandate.notBinding', 'Not binding: it says what the voters want done.');
const ELIGIBLE_UNRECORDED = (): Msg =>
  msg('pathway.mandate.eligibleUnrecorded', 'How many members could vote was not recorded when the vote ended.');

/** Item 2, the first lines of a mandate: who decided it, of how many, and that it binds nobody. */
export function decidedLines(rec: MandateRecord, w: RecordWords): Msg[] {
  const n = rec.voters;
  const { community, members: m } = w;
  if (rec.eligible !== null) {
    const v = rec.eligible;
    return [
      m !== null
        ? msgN('pathway.mandate.decidedBy', v, {
          one: 'Decided by {n} of the {v} member who could vote in {community}, a community of {m}.',
          other: 'Decided by {n} of the {v} members who could vote in {community}, a community of {m}.',
        }, { n, v, community, m })
        : msgN('pathway.mandate.decidedByNoSize', v, {
          one: 'Decided by {n} of the {v} member who could vote in {community}.',
          other: 'Decided by {n} of the {v} members who could vote in {community}.',
        }, { n, v, community }),
      NOT_BINDING(),
    ];
  }
  return [
    m !== null
      ? msgN('pathway.mandate.decidedByUnrecorded', n, {
        one: 'Decided by {n} voter in {community}, a community of {m}.',
        other: 'Decided by {n} voters in {community}, a community of {m}.',
      }, { n, community, m })
      : msgN('pathway.mandate.decidedByUnrecordedNoSize', n, {
        one: 'Decided by {n} voter in {community}.',
        other: 'Decided by {n} voters in {community}.',
      }, { n, community }),
    ELIGIBLE_UNRECORDED(),
    NOT_BINDING(),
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
      return msg('pathway.mandate.recapNoWinner', 'No solution won, so there is no mandate.');
    default:
      return null;
  }
}

/** Who voted, for a vote with no winner (which has no "Decided by" line). */
export function turnoutLines(rec: MandateRecord): Msg[] {
  const n = rec.voters;
  if (rec.eligible !== null) {
    const v = rec.eligible;
    return [msgN('pathway.mandate.turnout', v, {
      one: '{n} of the {v} member who could vote voted.',
      other: '{n} of the {v} members who could vote voted.',
    }, { n, v })];
  }
  return [
    msgN('pathway.mandate.turnoutUnrecorded', n, { one: '{n} person voted.', other: '{n} people voted.' }, { n }),
    ELIGIBLE_UNRECORDED(),
  ];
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

/** How many people back the mandate: a plain count, each person once. */
export const BACKERS = (n: number): Msg =>
  msgN('pathway.mandate.backers', n, { one: '{n} person backs this mandate', other: '{n} people back this mandate' }, { n });

/** The rule under the count. */
export const BACKING_RULE = (): Msg =>
  msg('pathway.mandate.backingRule', "Backing shows you still agree with this result. Everyone's backing counts the same.");

/** When the issue moved from step to step, as the movers' apps recorded it; or that it was not recorded. */
export function dateLines(rec: MandateRecord, w: RecordWords): Msg[] {
  if (rec.moves.length === 0) return [msg('pathway.mandate.datesNone', 'Dates not recorded.')];
  return [
    ...rec.moves.map((e) =>
      msg('pathway.mandate.moved', 'Moved to {stage} on {date} by {name}.', { stage: w.fmt.stage(e.stage), date: w.fmt.day(e.at), name: w.name(e.by) })),
    msg('pathway.mandate.datesSource', 'Dates as recorded by the app of the person who moved the issue on.'),
  ];
}

/** How voting ended, and what happened to its closing time. */
export function endingLines(rec: MandateRecord, w: RecordWords): Msg[] {
  const { fmt } = w;
  const out: Msg[] = [];
  const end = rec.ending;
  if (!end?.ended) {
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
  const n = rec.voters;
  if (n === 0) return [];
  const out: Msg[] = [];
  const k = rec.nonVerifiedBallots;
  if (k === null) {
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

/** Item 8: how to quote the mandate. */
export function quoteLine(rec: MandateRecord, w: RecordWords): Msg {
  const n = rec.voters;
  const title = w.fmt.quote(bareTitle(w.title));
  const end = rec.ending;
  if (end && rec.eligible !== null) {
    return msg('pathway.mandate.quote', 'To quote this mandate: {community}, {title}, decided {date} by {n} of {v}. {link}', {
      community: w.community, title, date: w.fmt.day(end.at), n, v: rec.eligible, link: w.link,
    });
  }
  if (end) {
    return msgN('pathway.mandate.quoteNoEligible', n, {
      one: 'To quote this mandate: {community}, {title}, decided {date} by {n} voter. {link}',
      other: 'To quote this mandate: {community}, {title}, decided {date} by {n} voters. {link}',
    }, { community: w.community, title, date: w.fmt.day(end.at), n, link: w.link });
  }
  return msgN('pathway.mandate.quoteUnrecorded', n, {
    one: 'To quote this mandate: {community}, {title}, decided by {n} voter. {link}',
    other: 'To quote this mandate: {community}, {title}, decided by {n} voters. {link}',
  }, { community: w.community, title, n, link: w.link });
}

/** "How we will know it worked": the winning solution's own signs, then any old review's, once each. */
export function signsOf(solution: RecordSolution | null): string[] {
  if (!solution) return [];
  const all = [...(solution.metrics ?? []), ...(solution.expertReviews ?? []).flatMap((r) => r.metrics ?? [])]
    .map((m) => (typeof m === 'string' ? m.trim() : ''))
    .filter(Boolean);
  return [...new Set(all)];
}
