// What moving an issue on needs beyond the sentences of moveEffects(): the
// words for a failed move, and the counts the `stage_log` entry for the
// Mandate keeps (PLAN.md 5.5.2: counts only; a secret vote's from the poll).
import type { TFunction } from '../../../i18n';
import { SECRET_VOTE_NOT_COUNTED } from '../../../services/contracts/secretBallot';
import { errorCode, errorKind, errorText } from '../../../services/errorText';
import { canParticipate } from '../../../services/trustModel';
import { everyoneVoted, voteClosedNow } from '../../../services/pathway/moveEffects';
import { ballotsOf, type Allocations } from '../../../services/pathway/ballotRule';
import { endCounts } from '../../../services/pathway/voters';
import type { ProgressInput, StageLogEntry, Step } from '../../../types/pathway';
import { pathStage } from '../../../services/pathway/shortPath';
import type { BoxFacts, NowNextState } from './useProgressInput';

export interface MoveFailure {
  text: string;
  /** The move may have happened: offer "Check again" before another try. */
  unsure: boolean;
}

/** An answer was lost: the move may have happened. */
export const moveUnsure = (t: TFunction): MoveFailure => ({
  text: t('pathway.nowNext.moveUnsure', 'We could not confirm that the issue moved on. Check before you try again.'),
  unsure: true,
});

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
  if (kind === 'declined' || kind === 'popupBlocked' || kind === 'signedOut' || kind === 'clock') return { text: errorText(err, t), unsure: false };
  return moveUnsure(t);
}

/** The contract itself said no, so this press moved nothing. (The demo layer answers in its words alone.) */
export const wasRefused = (err: unknown): boolean =>
  errorCode(err) === 'refused' || (err instanceof Error && /only advance one step at a time/i.test(err.message));

const STEPS: readonly Step[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
/** Whether `a` comes after `b`. */
export const isLater = (a: Step | null, b: Step): boolean => a !== null && STEPS.indexOf(a) > STEPS.indexOf(b);

/**
 * The open ballots that count: in a members vote those of the people on its list (null while the
 * list is not known), in any other vote every one.
 */
export function countedBallots(state: Pick<NowNextState, 'voters' | 'canVoteIds'>, allocations: Allocations): Allocations | null {
  if (state.voters.who !== 'members') return allocations;
  return state.canVoteIds ? ballotsOf(allocations, state.canVoteIds) : null;
}

/**
 * The log entry for a move to `stage`. For the Mandate it adds the vote's
 * counts: from the open ballots read when the confirmation opened, or for a
 * secret vote from the poll's numbers the page passed in. The entry of the move
 * that leaves Problem (`leavesProblem`) says how many members the community had,
 * for "{n} of {m} members" on the result.
 */
export function logEntry(
  stage: Step,
  by: string,
  at: string,
  input: ProgressInput,
  state: Pick<NowNextState, 'secret' | 'votePlan' | 'canVoteIds' | 'trust'>,
  allocations: Allocations | null,
  facts: BoxFacts,
  leavesProblem = stage === 'discussion',
): StageLogEntry {
  const entry: StageLogEntry & { members?: number } = { stage, at, by };
  // 0 is a list that could not be counted, not a community without members.
  if (leavesProblem && input.counts.members > 0) entry.members = input.counts.members;
  if (stage !== 'mandate') return entry;
  const ended: StageLogEntry['ended'] = voteClosedNow(input) ? 'atClose' : everyoneVoted(input) ? 'allVoted' : 'byMover';
  if (state.secret) {
    if (typeof facts.roll === 'number') entry.eligible = facts.roll;
    if (typeof facts.voters === 'number') entry.voters = facts.voters;
    entry.ended = ended;
    return entry;
  }
  const { trustKnown, trustOf } = state.trust;
  Object.assign(entry, endCounts({
    read: state.votePlan,
    ids: state.canVoteIds,
    allocations,
    isVerified: (v) => canParticipate('verified', trustOf(v), true),
    trustKnown,
  }));
  entry.ended = ended;
  return entry;
}

// ─── This reader's own moves ────────────────────────────────────────────────
// A move made on this page is not news to the person who made it: the live
// notice says nothing about it (MoveOnPanel and StartVoteSheet show the step
// once their writes are done, and put focus on the success row).

/** How long a move made here counts as this reader's own, once it is sent. */
const OWN_MOVE_MS = 2 * 60_000;
// By issue, each step with when it was asked for: opening a short issue's solutions makes two moves in a row.
const ownMoves = new Map<string, Map<Step, number>>();

/** Called just before this page asks to move `issueId` to `stage`. */
export function markOwnMove(issueId: string, stage: Step): void {
  const marks = ownMoves.get(issueId) ?? new Map<Step, number>();
  marks.set(stage, Date.now());
  ownMoves.set(issueId, marks);
}

/** Forgets the marks, or one step's: the move failed, or someone else moved the issue first. */
export function clearOwnMove(issueId: string, stage?: Step): void {
  if (stage) ownMoves.get(issueId)?.delete(stage);
  else ownMoves.delete(issueId);
}

/**
 * Whether `stage` is a step this page itself moved the issue to a moment ago.
 * Only a hint: the live notice also asks the move's record who made it.
 */
export function isOwnMove(issueId: string, stage: Step): boolean {
  const at = ownMoves.get(issueId)?.get(stage);
  return at !== undefined && Date.now() - at < OWN_MOVE_MS;
}

/**
 * The issue moved to another step than the one on screen. A short issue going from `discussion` to
 * `proposals` did not: both are Solutions there.
 */
export function heldBack({ snapshot, short }: Pick<NowNextState, 'snapshot' | 'short'>): boolean {
  return pathStage(snapshot.liveStage, !!short) !== pathStage(snapshot.shownStage, !!short);
}

/**
 * A short issue's sentence may open with its movers ("{by} can start the vote …"). With no name to
 * show they are "the issue's author", which takes a capital there; a name is left as its person wrote it.
 */
export function openWithCapital(text: string, short: ProgressInput['short']): string {
  if (!short || short.starter || !short.moversOr) return text;
  const by = short.moversOr;
  const capital = by.charAt(0).toUpperCase() + by.slice(1);
  const start = text.startsWith(by) ? capital + text.slice(by.length) : text;
  return start.replace(`. ${by}`, () => `. ${capital}`);
}
