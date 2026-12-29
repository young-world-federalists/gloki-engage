// What moving an issue on does, what to warn about first, and when it cannot
// happen yet (PLAN.md 5.5.2). Pure: no React, no reads, no clock (the time is
// `input.now`). The box (progress.ts) takes its author row's move and the reason
// a move button waits from here, so the two never disagree.
//
// The confirmation shows, in order: the title (`MOVING.title`), `warnings` (in
// the warning colour), `does`, the date or closing fields (not on the last
// move), `MOVING.noReturn` in the warning colour, then the button and "Cancel".
// With a `refusal` the button is disabled and the refusal is the reason.
import type { MoveEffects, MoveId, Msg, ProgressInput, StageLogEntry, Step } from '../../types/pathway';
import { openedTimetable } from './shortPath.ts';
import { MOVING, SHORT, englishFormat, type PathwayFormat } from './progressMessages.ts';

/** What a confirmation reads when it opens, beyond the box's input. All optional. */
export interface MoveFacts {
  /** To Solutions: members who added or agreed with a cause. */
  causePeople?: number | null;
  /** To Solutions or open solutions: the causes named so far; 0 gives the warning, null says that they could not be counted. */
  causes?: number | null;
  /** Open solutions: when the vote can start once they are open (`openedTimetable`). Left out: worked out here. */
  solutionsUntil?: string | null;
  /** Start the vote: members who are not verified yet (only counted when the Vote rule is "verified"). */
  unverified?: number | null;
  /** Start the vote: the ballot the rules in force give (W0-3b `ruleBallot`). */
  ballot?: { on: string[]; off: { id: string; why: 'merged' | 'noBacker' }[] } | null;
  /** Start the vote: the kind chosen in the sheet (default: not secret). */
  mode?: 'open' | 'secret';
  /** Short words of each solution, by id, to quote it. An id without words is quoted as itself. */
  labels?: Record<string, string>;
  /** Ending or publishing: the ids of the solutions with the most hearts now (two or more: a tie). */
  leaders?: string[] | null;
}

const NEXT_STEP: Record<Step, Step | null> = {
  problem: 'discussion',
  discussion: 'proposals',
  proposals: 'vote',
  vote: 'mandate',
  mandate: null,
};

/** The step after this one; null at the Mandate. */
export const nextStep = (step: Step): Step | null => NEXT_STEP[step];

/** The step a person sees next: a short issue goes from Problem to Solutions. */
export function nextShown(input: ProgressInput): Step | null {
  return input.short && input.stage === 'problem' ? 'proposals' : nextStep(input.stage);
}

/**
 * Short issues: how many more people must say it matters before solutions can open. A member
 * list that could not be counted (0) asks for one person, never none: only a list with one
 * name on it is a community of one.
 */
export function secondsMissing(input: ProgressInput): number {
  const { members, seconds, needed } = input.counts;
  return Math.max((members > 0 ? needed : Math.max(needed, 1)) - seconds, 0);
}

/** The moment `iso` is at or before `now`. False when either cannot be read. */
export function isPast(iso: string | null, now: string): boolean {
  if (!iso) return false;
  const at = Date.parse(iso);
  const nowMs = Date.parse(now);
  return !Number.isNaN(at) && !Number.isNaN(nowMs) && at <= nowMs;
}

/** No one can vote any more: the vote says so, or its closing time (fixed, or a secret vote's) has passed. */
export function voteClosedNow(input: ProgressInput): boolean {
  const { vote } = input;
  if (vote.closed) return true;
  const kept = vote.mode === 'secret' || vote.close === 'fixed';
  return kept && isPast(vote.closesAt, input.now);
}

/**
 * Everyone who can vote has voted (an open vote; known counts only). `voters` must count only
 * the ballots of the people who may vote (`votersAmong`), never a ballot from anyone else.
 */
export function everyoneVoted(input: ProgressInput): boolean {
  const { voters, canVote } = input.counts;
  return voters !== null && canVote !== null && canVote > 0 && voters >= canVote;
}

/**
 * The move that takes the issue from its step to the next, as its button names
 * it: an open vote is ended ("End the vote and publish") until its fixed closing
 * time, after which, and for a secret vote, the result is published. Null at the
 * Mandate.
 */
export function nextMove(input: ProgressInput): MoveId | null {
  if (input.short?.opening) return 'finishSolutions';
  if (input.short && input.stage === 'problem') return 'openSolutions';
  switch (input.stage) {
    case 'problem':
      return 'toCauses';
    case 'discussion':
      return 'toSolutions';
    case 'proposals':
      return 'startVote';
    case 'vote':
      // A secret vote ends at its closing time and its result shows by itself once counted
      // (plan.ts `resultIsOut`): nobody publishes it. An open vote with a fixed time does the same;
      // until then its button ends it early, once everyone has voted.
      // Except a secret vote with no plan this app can read: only the ballot holds its time, so nothing turns
      // the page, and a mover publishes it once it is counted (`moveRefusal` waits for that).
      if (input.vote.mode === 'secret' && input.vote.close !== 'none') return null;
      return voteClosedNow(input) ? 'publish' : 'endVote';
    default:
      return null;
  }
}

/** At the Vote, the move as it really is now (a secret or closed vote is published, an open one ended). */
function voteMove(move: MoveId, input: ProgressInput): MoveId {
  if (move !== 'endVote' && move !== 'publish') return move;
  return input.vote.mode === 'secret' || voteClosedNow(input) ? 'publish' : 'endVote';
}

/**
 * After a press that did not end well while the issue did move on: whose move that was. A refused press
 * moved nothing, so it was someone else's. After a lost answer the move's record tells; without one
 * ('unrecorded') it is taken for the person's own.
 */
export function whoseMove(answer: 'refused' | 'lost', record: Pick<StageLogEntry, 'by'> | null, me: string): 'mine' | 'other' | 'unrecorded' {
  if (answer === 'refused') return 'other';
  if (!record) return 'unrecorded';
  return record.by.toLowerCase() === me.toLowerCase() ? 'mine' : 'other';
}

/** How many solutions go on the ballot, when that is known. */
function ballotSize(input: ProgressInput, facts: MoveFacts): number | null {
  if (facts.ballot) return facts.ballot.on.length;
  if (input.counts.onBallot !== null) return input.counts.onBallot;
  return input.rules.needsBacker ? null : input.counts.solutions;
}

/**
 * Why `move` cannot happen now, or null. The button waits with this reason.
 * Unknown counts never refuse: the confirmation reads again before it opens.
 */
export function moveRefusal(
  move: MoveId,
  input: ProgressInput,
  facts: MoveFacts = {},
  format: PathwayFormat = englishFormat(),
): Msg | null {
  const { counts, vote } = input;
  switch (voteMove(move, input)) {
    case 'toCauses':
      return counts.seconds < counts.needed ? MOVING.moreNeeded(counts.needed - counts.seconds) : null;
    case 'toSolutions':
      return null;
    case 'openSolutions': {
      // People first, then the date.
      const missing = secondsMissing(input);
      const agreeBy = input.short?.timetable.agreeBy ?? null;
      const early = agreeBy !== null && !isPast(agreeBy, input.now);
      if (missing > 0) return early ? SHORT.needDate(missing, format.time(agreeBy)) : SHORT.needOnly(missing);
      return early ? SHORT.dateOnly(format.time(agreeBy)) : null;
    }
    case 'startVote': {
      // A short issue's dates only move later, so its vote never starts before the one members were shown.
      if (input.short && !isPast(input.short.timetable.solutionsUntil, input.now)) {
        return SHORT.moveVoteFrom(format.time(input.short.timetable.solutionsUntil));
      }
      if (counts.solutions === 0) return MOVING.refuseNoSolutions();
      return ballotSize(input, facts) === 0 ? MOVING.refuseEmptyBallot() : null;
    }
    case 'endVote':
      // A fixed closing time is kept: the vote ends early only once everyone who can vote has voted.
      return vote.close === 'fixed' && vote.closesAt && !voteClosedNow(input) && !everyoneVoted(input)
        ? MOVING.refuseEarly(format.time(vote.closesAt))
        : null;
    case 'publish':
      if (vote.mode !== 'secret' || vote.counted) return null;
      if (!vote.closesAt) return MOVING.refuseUncountedNoDate();
      return voteClosedNow(input)
        ? MOVING.refuseUncountedPast(format.time(vote.closesAt))
        : MOVING.refuseUncounted(format.time(vote.closesAt));
    default:
      return null;
  }
}

/**
 * What `move` does, what to warn about, and whether it is refused, read fresh
 * when the confirmation opens. `ballot` is the start sheet's ballot, passed on.
 * When the move is refused, `does` and `warnings` are empty.
 */
export function moveEffects(
  move: MoveId,
  input: ProgressInput,
  facts: MoveFacts = {},
  format: PathwayFormat = englishFormat(),
): MoveEffects {
  const { counts, vote, rules } = input;
  const ballot = move === 'startVote' ? (facts.ballot ?? null) : null;
  const refusal = moveRefusal(move, input, facts, format);
  if (refusal) return { does: [], warnings: [], refusal, ballot };

  const does: Msg[] = [];
  const warnings: Msg[] = [];
  const quoted = (ids: string[]) => format.list(ids.map((id) => format.quote(facts.labels?.[id] ?? id)));
  const leaders = facts.leaders ?? null;
  const tied = !!leaders && leaders.length > 1;
  // `voters` counts only the people who may vote; hearts from anyone else still count in the
  // tally (`leaders`), so a vote with a leader is never said to have no result.
  const empty = counts.voters === 0 && !(leaders && leaders.length > 0);

  switch (voteMove(move, input)) {
    case 'toCauses':
      does.push(MOVING.effectCauses());
      break;

    case 'toSolutions': {
      if (facts.causes === null) warnings.push(SHORT.causesUnread());
      else if (counts.causes === 0) warnings.push(MOVING.warnNoCauses());
      else if (typeof facts.causePeople === 'number' && facts.causePeople * 2 < counts.members) {
        warnings.push(MOVING.warnFewCauses(facts.causePeople, counts.members));
      }
      does.push(MOVING.effectSolutionsUntilVote());
      break;
    }

    case 'openSolutions': {
      if (facts.causes === null) warnings.push(SHORT.causesUnread());
      else if (facts.causes === 0) warnings.push(MOVING.warnNoCauses());
      does.push(SHORT.opens(), SHORT.opensClosed());
      const voteFrom = facts.solutionsUntil
        ?? (input.short ? openedTimetable(input.short.timetable, Date.parse(input.now)).solutionsUntil : null);
      if (voteFrom) does.push(SHORT.voteThen(format.time(voteFrom)));
      break;
    }

    case 'finishSolutions':
      does.push(SHORT.finishDoes());
      break;

    case 'startVote': {
      const mode = facts.mode ?? 'open';
      if (ballotSize(input, facts) === 1) warnings.push(MOVING.warnOneOnBallot());
      const u = facts.unverified;
      if (input.voteRule === 'verified' && typeof u === 'number' && u > 0) {
        warnings.push(mode === 'secret' ? MOVING.warnUnverifiedSecret(u, counts.members) : MOVING.warnUnverifiedLate(u, counts.members));
      }
      if (ballot && ballot.on.length > 0) {
        does.push(MOVING.ballotOn(ballot.on.length, quoted(ballot.on)));
        const off = rules.needsBacker ? ballot.off.filter((o) => o.why === 'noBacker').map((o) => o.id) : [];
        if (off.length > 0) does.push(MOVING.ballotOff(off.length, quoted(off)));
      }
      does.push(MOVING.effectVoteCloses());
      if (mode !== 'secret') does.push(MOVING.effectVoteOpen());
      break;
    }

    case 'endVote': {
      if (vote.close === 'advisory' && vote.closesAt && !isPast(vote.closesAt, input.now)) {
        warnings.push(MOVING.warnPlannedClose(format.time(vote.closesAt)));
      }
      if (!empty && counts.voters !== null && counts.canVote !== null && counts.voters < counts.canVote) {
        warnings.push(MOVING.warnLeftOut(counts.voters, counts.canVote));
      }
      if (tied && leaders) warnings.push(MOVING.warnTied(quoted(leaders)));
      else if (empty) warnings.push(MOVING.warnEmpty());
      does.push(tied || empty ? MOVING.effectEndOpenNoWinner() : MOVING.effectEndOpen());
      break;
    }

    case 'publish': {
      if (tied && leaders) warnings.push(MOVING.warnTiedFinal(quoted(leaders)));
      else if (empty) warnings.push(MOVING.warnEmptyFinal());
      does.push(MOVING.effectPublish());
      break;
    }
  }
  return { does, warnings, refusal: null, ballot };
}
