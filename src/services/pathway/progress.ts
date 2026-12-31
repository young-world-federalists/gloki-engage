// The issue box's content (PLAN.md 5.5.1): for one person at one step, the
// heading, one "you" sentence, one action, one status line (what is true so
// far, then what comes next and who starts it) and, for the people who move the
// issue on, their row. Pure: no React, no reads, no clock (the time is
// `input.now`). W1-B's box is a view over this.
//
// Who is reading (`input.person`):
//   'author'       the person who started the issue (with `isMover`);
//   'member'       a member who can act (a co-author is a 'member' with `isMover`);
//   'unverified'   a member who is not verified yet. Under a Vote rule of
//                  "verified" they cannot vote or back the mandate; with
//                  "members" they read what a member reads;
//   'notOnList'    a member who is not on a secret vote's voter list (as a
//                  member everywhere else);
//   'nonMember'    signed in, not a member of an open community (the page's
//                  own answer on membership; the Problem's count is left out
//                  when the community's members cannot be counted);
//   'organisation' an organisation's account.
// In a members vote (`voteRule` 'members' from its plan) nobody is 'unverified' to the
// Vote: `joinedLate` is a member who joined after it started, and `votersUnread` says that
// this device could not read who can vote. Both read their own sentence and get no action.
// `isMover` adds the author row. `me.vouches` and `me.vouchesNeeded` are the
// registry's numbers (`requiredVouches`); 0 needed means "not known".
// `plannedUntil` is the plan's date only when the plan's step is the issue's
// step; `vote.lastChange.by` is shown as given, so pass a name.
//
// A short issue (`input.short`, services/pathway/shortPath.ts) has its own Problem and
// Solutions (`shortContent`); everything after them is the same for every issue.
//
// A view has at most four parts for anyone who does not move the issue on:
// heading, `you`, `action`, and the status part (`status`, then `verifyLine`
// in the same block, with a "Get verified" text button after it).
import type { ActionId, AuthorTool, Msg, ProgressInput, ProgressView } from '../../types/pathway';
import { BOX, MOVING, SHORT, VOTERS, englishFormat, type PathwayFormat } from './progressMessages.ts';
import { CO_AUTHORS, coAuthorsOn } from './decisions.ts';
import { everyoneVoted, isPast, moveRefusal, nextMove, nextStep, secondsMissing, voteClosedNow } from './moveEffects.ts';

interface StepContent {
  heading: Msg;
  you: Msg | null;
  action: ActionId | null;
  /** What is true so far. */
  count: Msg[];
  /** What comes next and who starts it, for people who do not move it on. */
  next: Msg[];
  /** The dates the people who move it on read in place of `next`. */
  moverNext: Msg[];
  /** The issue looks ready for its next step. */
  ready: boolean;
}

/** "Next: …" with a planned date for Causes and Solutions, and the movers' dates. */
function planLines(input: ProgressInput, format: PathwayFormat, nextName: string): { next: Msg; moverNext: Msg[]; past: boolean } {
  const until = input.plannedUntil && !Number.isNaN(Date.parse(input.plannedUntil)) ? input.plannedUntil : null;
  if (!until) return { next: MOVING.nextWaiting(nextName, input.movers), moverNext: [], past: false };
  const date = format.day(until);
  const past = isPast(until, input.now);
  return past
    ? { next: BOX.nextPlannedPast(nextName, date, input.movers), moverNext: [BOX.plannedPast(date)], past }
    : { next: BOX.nextPlanned(nextName, date, input.movers), moverNext: [BOX.planned(date)], past };
}

/** A short issue's Problem and Solutions. Its Vote and its result are everyone's: null. */
function shortContent(input: ProgressInput, format: PathwayFormat): StepContent | null {
  const { short, counts, me, person } = input;
  if (!short) return null;
  const by = short.moversOr;

  if (input.stage === 'problem') {
    // No members counted: no count, as in a five-step issue, and nothing said about how many agree.
    const known = counts.members > 0;
    const met = known && secondsMissing(input) === 0;
    const alone = known && counts.needed === 0;
    const starter = person === 'author' ? 'you' : short.starter;
    const date = format.time(short.timetable.agreeBy);
    const past = isPast(short.timetable.agreeBy, input.now);
    const tooFew = past && known && !met;
    return {
      heading: SHORT.matterHeading(),
      you: me.seconded === 'up' ? SHORT.matterYouUp() : me.seconded === 'down' ? BOX.problemYouNotForMe() : SHORT.matterYou(),
      action: 'second',
      count: !known
        ? []
        // "You are the only member" is true only for whoever is one.
        : alone && person !== 'nonMember' && person !== 'organisation'
          ? [SHORT.matterAlone()]
          : [met ? SHORT.mattersMet(counts.seconds, starter) : SHORT.matters(counts.seconds, counts.needed, starter)],
      next: met ? [past ? SHORT.waitOpen(by) : SHORT.nextOpens(by, date)] : tooFew ? [SHORT.stillOpen(date)] : past ? [] : [SHORT.nextIfAgreed(date)],
      moverNext: tooFew ? [SHORT.agreeByWas(date)] : [],
      ready: met && past,
    };
  }

  if (input.stage === 'proposals') {
    const date = format.time(short.timetable.solutionsUntil);
    const past = isPast(short.timetable.solutionsUntil, input.now);
    return {
      ...solutionsContent(input),
      next: [past ? SHORT.waitVote(by) : SHORT.boxVoteFrom(by, date)],
      moverNext: short.opening ? [SHORT.halfOpen()] : past ? [SHORT.voteCould(date)] : [],
      ready: past,
    };
  }
  return null;
}

/** What Solutions asks and counts, the same for every issue. */
function solutionsContent({ counts, rules }: ProgressInput): Pick<StepContent, 'heading' | 'you' | 'action' | 'count'> {
  const count: Msg[] = [];
  if (counts.solutions !== null) count.push(BOX.solutionsCount(counts.solutions));
  if (rules.needsBacker && counts.onBallot !== null) count.push(BOX.onBallot(counts.onBallot));
  return {
    heading: BOX.solutionsHeading(),
    you: rules.needsBacker ? BOX.solutionsYouBallot() : BOX.solutionsYou(),
    action: 'addSolution',
    count,
  };
}

/** A vote chosen to be secret whose ballot no author has set up: nobody can have voted. */
const neverSetUp = ({ vote }: ProgressInput): boolean => vote.mode === 'secret' && vote.listMade === false;

function stepContent(input: ProgressInput, format: PathwayFormat): StepContent {
  const short = shortContent(input, format);
  if (short) return short;
  const { counts, vote, rules, me } = input;
  const mover = input.movers;
  const next = nextStep(input.stage);
  const nextName = next ? format.stage(next) : '';

  switch (input.stage) {
    case 'problem': {
      // No members counted (a reader who cannot read the community's list): no count, never "0 of 0".
      const known = counts.members > 0;
      const met = known && counts.seconds >= counts.needed;
      return {
        heading: BOX.problemHeading(),
        you: me.seconded === 'up' ? BOX.problemYouSeconded() : me.seconded === 'down' ? BOX.problemYouNotForMe() : BOX.problemYou(),
        action: 'second',
        count: !known ? [] : [met ? BOX.problemSecondedMet(counts.seconds, counts.members) : BOX.problemSeconded(counts.seconds, counts.members, counts.needed)],
        next: [met ? MOVING.nextReady(nextName, mover) : MOVING.nextWaiting(nextName, mover)],
        moverNext: [],
        ready: met,
      };
    }

    case 'discussion': {
      const plan = planLines(input, format, nextName);
      return {
        heading: BOX.causesHeading(),
        you: BOX.causesYou(),
        action: 'addCause',
        count: counts.causes === null ? [] : [counts.causes === 0 ? BOX.causesNone() : BOX.causesCount(counts.causes)],
        next: [plan.next],
        moverNext: plan.moverNext,
        ready: plan.past,
      };
    }

    case 'proposals': {
      const plan = planLines(input, format, nextName);
      return {
        ...solutionsContent(input),
        next: [plan.next, BOX.solutionsThenClosed()],
        moverNext: plan.moverNext,
        ready: plan.past,
      };
    }

    case 'vote': {
      if (neverSetUp(input)) {
        const lines = isPast(vote.closesAt, input.now) ? [BOX.voteNeverSetUp(), BOX.voteSetUpAgain()] : [BOX.voteSetUpWaits()];
        return { heading: BOX.voteHeading(), you: null, action: null, count: [], next: lines, moverNext: lines.slice(0, 1), ready: false };
      }
      const secret = vote.mode === 'secret';
      const closed = voteClosedNow(input);
      const when = vote.closesAt ? format.time(vote.closesAt) : null;

      let you: Msg | null;
      let action: ActionId | null = null;
      if (me.voted) {
        if (closed) you = BOX.voteYouVoted();
        // A secret vote's results come when its ballots can be opened (the poll's time), not at its close.
        else if (secret) you = vote.resultsAt ? BOX.voteYouVotedSecret(format.time(vote.resultsAt)) : BOX.voteYouVoted();
        else you = rules.resultsAfterVoting ? BOX.voteYouVotedResults() : BOX.voteYouVoted();
      } else if (closed) {
        you = null;
      } else if (me.ballotWaiting) {
        // A secret ballot made on this device that is not in yet: never "You voted" (release test, 31 December 2026).
        you = BOX.voteBallotWaiting();
        action = 'toBallot';
      } else {
        you = BOX.voteYou();
        action = 'toBallot';
      }

      const count: Msg[] = [];
      if (secret && counts.voters !== null && counts.roll !== null) count.push(BOX.voteVotedRoll(counts.voters, counts.roll));
      if (!secret && counts.voters !== null && counts.canVote !== null) count.push(BOX.voteVoted(counts.voters, counts.canVote));

      const nextLines: Msg[] = [];
      const moverNext: Msg[] = [];
      if (secret) {
        if (when) moverNext.push(closed ? BOX.voteClosed(when) : BOX.voteCloses(when));
        // With no plan this app can read, nothing turns the page at the close: a mover publishes the result.
        const byItself = vote.close !== 'none';
        if (vote.counted && when && byItself) nextLines.push(BOX.voteFixedPast(when));
        else {
          if (when) nextLines.push(closed ? BOX.voteClosed(when) : BOX.voteCloses(when));
          nextLines.push(byItself ? BOX.voteAfterCount() : BOX.votePublishAfterCount(mover));
        }
      } else if (vote.close === 'fixed' && when) {
        nextLines.push(closed ? BOX.voteFixedPast(when) : BOX.voteFixed(when));
        moverNext.push(closed ? BOX.voteClosed(when) : BOX.voteCloses(when));
        if (vote.lastChange) {
          const moved = BOX.closeMoved(format.time(vote.lastChange.closesAt), vote.lastChange.by);
          nextLines.push(moved);
          moverNext.push(moved);
        }
      } else if (vote.close === 'advisory' && when) {
        nextLines.push(BOX.voteAdvisory(when, mover));
        moverNext.push(isPast(vote.closesAt, input.now) ? MOVING.warnPlannedClose(when) : BOX.votePlannedClose(when));
      } else {
        nextLines.push(BOX.voteNoClose(mover));
        moverNext.push(BOX.voteNoCloseSet());
      }

      // Ready for a mover: a vote that closes at a kept time needs nobody once it has closed (its
      // result shows by itself), so members are not asked to remind anyone then.
      const ready = secret
        ? false
        : vote.close === 'fixed' && vote.closesAt
          ? !closed && everyoneVoted(input)
          : closed || everyoneVoted(input) || (vote.close === 'advisory' && isPast(vote.closesAt, input.now));
      return { heading: BOX.voteHeading(), you, action, count, next: nextLines, moverNext, ready };
    }

    default: {
      // The Mandate: the last step.
      const status = vote.outcome === 'winner' ? BOX.mandateStatus() : vote.outcome ? BOX.mandateStatusNone() : vote.counting ? BOX.voteAfterCount() : BOX.lastStep();
      const base = { count: [], next: [status], moverNext: [status], ready: false };
      if (vote.outcome === 'winner' && me.agreed) {
        return { ...base, heading: BOX.mandateHeading(), you: BOX.mandateAgreed(), action: me.pledged === false ? 'pledge' : null };
      }
      if (vote.outcome === 'winner') return { ...base, heading: BOX.mandateHeading(), you: BOX.mandateYou(), action: 'backMandate' };
      const noWinner = vote.outcome === 'tied' || vote.outcome === 'empty';
      return {
        ...base,
        heading: vote.outcome === 'tied' ? BOX.mandateHeadingTied() : vote.outcome === 'empty' ? BOX.mandateHeadingEmpty() : BOX.mandateHeadingUnknown(),
        you: null,
        action: noWinner && input.isMover ? 'newIssueFrom' : null,
      };
    }
  }
}

/**
 * The view while the page still shows a step the issue has left ("Show {stage}" waits above it): what is
 * true so far stays, and nothing of the old step is asked, announced or offered any more.
 */
export function leftStepView(view: ProgressView): ProgressView {
  const stays = view.action === null || view.action === 'join' || view.action === 'getVerified';
  return {
    ...view,
    you: stays ? view.you : null,
    action: stays ? view.action : null,
    status: view.facts,
    remind: false,
    authorRow: view.authorRow ? { ...view.authorRow, move: null, disabledReason: null } : null,
  };
}

/** The "More for authors" sheet's entries at this step, in order. */
function authorTools(input: ProgressInput, coAuthors: 'A' | 'B' | 'C'): AuthorTool[] {
  const tools: AuthorTool[] = [];
  const { stage, vote } = input;
  if (input.short) {
    // One date per step, in the timetable; a short issue has no other plan.
    if (stage === 'problem' || stage === 'proposals') tools.push('moveDate');
  } else if (stage === 'discussion' || stage === 'proposals') tools.push('planDate');
  if (stage === 'vote' && vote.mode !== 'secret' && vote.close === 'fixed' && !voteClosedNow(input)) tools.push('changeClose');
  // Edit only until someone other than an author has answered: W1-F's sheet keeps that rule.
  if (stage === 'problem') tools.push('editProblem');
  // At the Mandate too (council e4, 26 Dec 2026; Eston has not been asked yet, one line to take back): whoever is added can post news on the
  // result, so it does not stop when its starter moves on. The contract has always allowed it (`add_co_author`).
  // The starter adds, whether or not they may vote: from the Vote on an unverified starter reads as 'unverified'
  // (or 'notOnList', or an organisation). A co-author can read so too: `usableTools` leaves the tool to the starter.
  if (input.isMover && input.person !== 'member' && coAuthorsOn(coAuthors)) tools.push('addMover');
  if (stage !== 'mandate' || vote.outcome) tools.push('tellMembers');
  return tools;
}

/**
 * The box for this person at this step. `format` gives step names, dates and
 * quotes in the reader's language (`pathwayFormat(locale, (s) => t(\`stage.${s}\`))`);
 * `coAuthors` is Decision 2's letter (`CO_AUTHORS` unless a test says otherwise).
 */
export function progress(
  input: ProgressInput,
  format: PathwayFormat = englishFormat(),
  coAuthors: 'A' | 'B' | 'C' = CO_AUTHORS,
): ProgressView {
  const content = stepContent(input, format);
  const { stage, person, me, vote } = input;
  let { you, action } = content;
  let verifyLine: Msg[] | null = null;

  const blocked = person === 'unverified' && input.voteRule === 'verified';
  const secretVote = stage === 'vote' && vote.mode === 'secret';
  const lacksVouches = me.vouchesNeeded > 0 && me.vouches < me.vouchesNeeded;

  if (person === 'nonMember') {
    you = input.community.trim() ? BOX.join(input.community) : BOX.joinThis();
    action = 'join';
  } else if (person === 'organisation') {
    you = BOX.organisation();
    action = null;
  } else if (stage === 'vote' && (input.votersUnread || input.joinedLate)) {
    // A members vote: its list closed when it started, or this device could not read it.
    you = input.votersUnread ? VOTERS.unread() : voteClosedNow(input) ? null : VOTERS.joinedLate();
    action = null;
  } else if (secretVote && vote.listMade !== false && (person === 'notOnList' || blocked)) {
    you = blocked || (lacksVouches && input.voteRule === 'verified') ? BOX.notOnListUnverified() : BOX.notOnList();
    action = null;
  } else if (blocked && stage === 'proposals') {
    verifyLine = [me.vouchesNeeded > 0 ? BOX.verifyToVote(me.vouchesNeeded, me.vouches) : BOX.verifyToVoteNoCount()];
    if (input.secretOffered) verifyLine.push(BOX.verifySecretList());
  } else if (blocked && secretVote) {
    // No voter list yet: whoever is verified when an author sets the vote up can be on it.
    you = me.vouchesNeeded > 0 ? BOX.verifyToVote(me.vouchesNeeded, me.vouches) : BOX.verifyToVoteNoCount();
    verifyLine = [BOX.verifySecretList()];
    action = 'getVerified';
  } else if (blocked && stage === 'vote') {
    // Main content at the Vote, while one can still be verified in time.
    if (voteClosedNow(input)) {
      you = null;
      action = null;
    } else {
      you = me.vouchesNeeded > 0 ? BOX.verifyVote(me.vouchesNeeded, me.vouches) : BOX.verifyVoteNoCount();
      action = 'getVerified';
    }
  } else if (blocked && stage === 'mandate' && vote.outcome === 'winner') {
    you = me.vouchesNeeded > 0 ? BOX.verifyMandate(me.vouchesNeeded, me.vouches) : BOX.verifyMandateNoCount();
    action = 'getVerified';
  }

  const mover = input.isMover;
  const move = mover ? nextMove(input) : null;
  const authorRow: ProgressView['authorRow'] = mover
    ? {
        sentence:
          stage === 'mandate'
            // While the ballots are being opened, or the count was not read, there is no result to tell.
            ? vote.outcome ? BOX.tellResult() : null
            : stage === 'vote' && !move
              ? neverSetUp(input) ? BOX.voteSetUpHere() : BOX.resultByItself()
              // An open vote with a kept closing time ends by itself too: the refusal or the status names the time.
              : stage === 'vote' && vote.close === 'fixed' && vote.closesAt
              ? null
              : input.otherMovers
              ? MOVING.youAndOthersMove(input.otherMovers)
              : MOVING.youMove(),
        move,
        disabledReason: move ? moveRefusal(move, input, {}, format) : null,
        more: authorTools(input, coAuthors),
        // Only a short issue's row carries the field: a five-step issue's view stays as it was.
        ...(input.short
          ? { offerCoAuthor: stage === 'problem' && person === 'author' && !input.otherMovers && coAuthorsOn(coAuthors) ? SHORT.coAuthorWhy() : null }
          : {}),
      }
    : null;

  return {
    heading: content.heading,
    you,
    action,
    // The author row replaces "who starts it next" for the people who move it on.
    status: [...content.count, ...(mover ? content.moverNext : content.next)],
    facts: content.count,
    remind: !mover && person !== 'nonMember' && person !== 'organisation' && content.ready,
    verifyLine,
    authorRow,
  };
}
