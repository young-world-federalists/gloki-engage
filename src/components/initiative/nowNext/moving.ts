// What moving an issue on needs beyond the sentences of moveEffects(): the
// words for a failed move, and the counts the `stage_log` entry for the
// Mandate keeps (PLAN.md 5.5.2: counts only; a secret vote's from the poll).
import type { TFunction } from '../../../i18n';
import { SECRET_VOTE_NOT_COUNTED } from '../../../services/contracts/secretBallot';
import { errorKind, errorText } from '../../../services/errorText';
import { canParticipate } from '../../../services/trustModel';
import { everyoneVoted, voteClosedNow } from '../../../services/pathway/moveEffects';
import { tallyOnBallot, votersAmong, type Allocations } from '../../../services/pathway/ballotRule';
import type { ProgressInput, StageLogEntry, Step } from '../../../types/pathway';
import type { BoxFacts, NowNextState } from './useProgressInput';

export interface MoveFailure {
  text: string;
  /** The move may have happened: offer "Check again" before another try. */
  unsure: boolean;
}

/** Why a move did not go through, in the reader's words. */
export function moveFailure(err: unknown, t: TFunction): MoveFailure {
  if (err instanceof Error && err.name === SECRET_VOTE_NOT_COUNTED) {
    // The same words the old move bar used (already in fr and sw).
    return {
      text: t('dashboard.advance.secretVoteOpen', 'This is a secret vote and the result is not out yet. The issue can move on once the votes are counted.'),
      unsure: false,
    };
  }
  const kind = errorKind(err);
  if (kind === 'declined' || kind === 'popupBlocked' || kind === 'signedOut') return { text: errorText(err, t), unsure: false };
  return {
    text: t('pathway.nowNext.moveUnsure', 'We could not confirm that the issue moved on. Check before you try again.'),
    unsure: true,
  };
}

const STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
/** Whether `a` comes after `b`. */
export const isLater = (a: Step | null, b: Step): boolean => a !== null && STEPS.indexOf(a) > STEPS.indexOf(b);

/**
 * The log entry for a move to `stage`. For the Mandate it adds the vote's
 * counts: from the open ballots read when the confirmation opened, or for a
 * secret vote from the poll's numbers the page passed in.
 */
export function logEntry(
  stage: Step,
  by: string,
  at: string,
  input: ProgressInput,
  state: Pick<NowNextState, 'secret' | 'votePlan' | 'canVoteIds' | 'trust' | 'members'>,
  allocations: Allocations | null,
  facts: BoxFacts,
): StageLogEntry {
  const entry: StageLogEntry = { stage, at, by };
  if (stage !== 'mandate') return entry;
  const ended: StageLogEntry['ended'] = voteClosedNow(input) ? 'atClose' : everyoneVoted(input) ? 'allVoted' : 'byMover';
  if (state.secret) {
    if (typeof facts.roll === 'number') entry.eligible = facts.roll;
    if (typeof facts.voters === 'number') entry.voters = facts.voters;
    entry.ended = ended;
    return entry;
  }
  if (state.canVoteIds) entry.eligible = state.canVoteIds.length;
  if (allocations) {
    // Of the people who could vote (as `eligible`); every ballot when they are not known. The
    // non-verified count is taken from the same people, so it never exceeds `voters`.
    const eligible = state.canVoteIds ? new Set(state.canVoteIds.map((id) => id.toLowerCase())) : null;
    const voters = Object.keys(allocations).filter((v) => !eligible || eligible.has(v.toLowerCase()));
    entry.voters = votersAmong(allocations, state.canVoteIds) ?? voters.length;
    const { trustKnown, trustOf } = state.trust;
    if (voters.every((v) => trustKnown(v))) {
      entry.nonVerifiedBallots = voters.filter((v) => !canParticipate('verified', trustOf(v), true)).length;
    }
    if (state.votePlan.kind === 'plan') entry.offBallotBallots = tallyOnBallot(allocations, state.votePlan.plan.ballot).offBallotBallots;
  }
  entry.ended = ended;
  return entry;
}

// ─── This reader's own moves ────────────────────────────────────────────────
// A move made on this page is not news to the person who made it: the live
// notice says nothing about it (MoveOnPanel and StartVoteSheet show the step
// once their writes are done, and put focus on the success row).

/** How long a move made here counts as this reader's own, once it is sent. */
const OWN_MOVE_MS = 2 * 60_000;
const ownMoves = new Map<string, { stage: Step; at: number }>();

/** Called just before this page asks to move `issueId` to `stage`. */
export function markOwnMove(issueId: string, stage: Step): void {
  ownMoves.set(issueId, { stage, at: Date.now() });
}

/** Forgets the mark: the move failed, or someone else moved the issue first. */
export function clearOwnMove(issueId: string): void {
  ownMoves.delete(issueId);
}

/**
 * Whether `stage` is a step this page itself moved the issue to a moment ago.
 * Only a hint: the live notice also asks the move's record who made it.
 */
export function isOwnMove(issueId: string, stage: Step): boolean {
  const own = ownMoves.get(issueId);
  return !!own && own.stage === stage && Date.now() - own.at < OWN_MOVE_MS;
}
