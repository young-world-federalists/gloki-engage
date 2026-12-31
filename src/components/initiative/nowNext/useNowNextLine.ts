// The words of an issue card's last line (PLAN.md 5.2 W1-B): "Your turn: …"
// when the reader can act, else what comes next, else nothing. A view over
// progress() for a card. Mount it only once the card is near the screen: it
// reads the issue then (the shared snapshot and roles, and at most the
// reader's own answer at the Problem or an open vote's ballots).
import { useI18n } from '../../../i18n';
import { progress } from '../../../services/pathway/progress';
import { isPast, nextShown, secondsMissing } from '../../../services/pathway/moveEffects';
import { msgText } from '../../../services/pathway/progressMessages';
import { roundMayBeOpen } from '../../../services/homeSeen';
import type { Msg } from '../../../types/pathway';
import { useIssueSnapshot } from '../../../hooks/useIssueSnapshot';
import { openWithCapital } from './moving';
import { useProgressInput } from './useProgressInput';

// Counts are the box's; a card's line says what comes next.
const COUNT_KEYS = new Set([
  'pathway.box.problemSeconded', 'pathway.box.problemSecondedMet', 'pathway.box.causesCount', 'pathway.box.causesNone',
  'pathway.box.solutionsCount', 'pathway.box.onBallot', 'pathway.box.voteVoted', 'pathway.box.voteVotedRoll',
  'council.p.box.matterCount', 'council.p.box.matterCountAnon', 'council.p.box.matterCountYou', 'council.p.box.matterMet',
  'council.p.box.matterMetAnon', 'council.p.box.matterMetYou', 'council.p.box.matterAlone',
]);

/** The reader's line on an issue, with what home needs to sort it. */
export interface NowNext {
  text: string;
  /** "Your turn: …": the reader can act now. */
  turn: boolean;
  /** The issue waits for the people who can move it on, and the reader is one of them. */
  move: boolean;
  /** An open vote's closing time (ISO), while it is ahead; a secret vote's too. */
  closesAt: string | null;
  /** The issue is at Vote and the vote is secret, set up or not, or it is a pilot round before its close: the same for every reader, voted or not. */
  secret: boolean;
}

/** The line for this reader, or null (nothing to say, not read yet, or the Mandate). */
export function useNowNextLine(issueId: string, communityId: string): string | null {
  return useNowNextRead(issueId, communityId).line?.text || null;
}

/**
 * The same line, with whether it is the reader's turn and when the vote closes, and whether the issue
 * has been read (`settled`: read, or its read failed). Home's "For you" uses it: it makes the requests a
 * card makes, no more, and the same whether or not the reader voted in a secret vote.
 */
export function useNowNextRead(issueId: string, communityId: string): { settled: boolean; line: NowNext | null } {
  const state = useProgressInput(issueId, communityId, { light: true });
  const line = useLineOf(state);
  return { settled: state.status !== 'loading', line };
}

function useLineOf(state: ReturnType<typeof useProgressInput>): NowNext | null {
  const { t, tn } = useI18n();
  const { issueId } = state;
  const { input, format } = state;
  // The same shared reading useProgressInput uses: no request of its own.
  const { properties } = useIssueSnapshot(issueId);
  // From the issue's own record, never from this device's receipts.
  const secret = input?.stage === 'vote' && input.vote.mode === 'secret';
  const line = (text: string, turn = false, closesAt: string | null = null): NowNext => ({ text, turn, move: false, closesAt, secret });
  const moveLine = (text: string): NowNext => ({ text, turn: true, move: true, closesAt: null, secret });
  // A pilot round is an issue on the network, and nothing of the pathway applies to it.
  if (state.status === 'ready' && properties.pilot_round) {
    // Its two secret ballots may be open, for all this card knows.
    return { ...line(t('council.f.issue.isRound', 'This is a round. It runs on its own page.')), secret: roundMayBeOpen(properties.pilot_round, Date.parse(input?.now ?? '')) };
  }
  if (state.status !== 'ready' || !input || input.stage === 'mandate') return null;
  const view = progress(input, format);
  const next = nextShown(input);

  const row = view.authorRow;
  if (row?.move && !row.disabledReason && next) {
    if (row.move === 'openSolutions') return moveLine(t('council.p.line.open', 'Your turn: open solutions.'));
    if (row.move === 'finishSolutions') return moveLine(t('council.p.line.finish', 'Your turn: finish opening solutions.'));
    // A card does not read the solutions, and without one that can be voted on the page refuses the start.
    if (row.move === 'startVote') return moveLine(t('council.p.line.seeVote', 'Your turn: see if the vote can start.'));
    // A short issue's result is not a step to move to: its moves are named by their own buttons.
    if (input.short) return moveLine(t('council.p.line.publish', 'Your turn: publish the result.'));
    return moveLine(t('pathway.nowNext.turnMove', 'Your turn: move it to {next}.', { next: format.stage(next) }));
  }
  // A short issue at Problem: nobody asks its starter whether it matters to them. While people are
  // missing they find them; a co-author does too, once they have answered for themselves.
  const { short } = input;
  const starter = input.person === 'author';
  if (short && input.stage === 'problem' && row?.move && (starter || input.me.seconded !== null) && secondsMissing(input) > 0) {
    return moveLine(t('council.p.line.askOthers', 'Your turn: ask others if it matters to them too.'));
  }
  if (view.action === 'second' && input.me.seconded === null && !(short && starter)) {
    if (input.short) return line(t('council.p.line.matter', 'Your turn: say if this matters to you.'), true);
    return line(t('pathway.nowNext.turnSecond', 'Your turn: second it, or say it is not for you.'), true);
  }
  if (view.action === 'addCause') return line(t('pathway.nowNext.turnCause', 'Your turn: add a cause, or agree with one.'), true);
  if (view.action === 'addSolution') return line(t('pathway.nowNext.turnSolution', 'Your turn: add a solution, or back one.'), true);
  if (view.action === 'toBallot') {
    // A secret vote planned but not set up yet takes no ballots: nobody's turn, and no date.
    if (secret && input.vote.listMade === false) return line(t('council.h.home.secretNotOpen', 'Secret vote. It is not open yet.'));
    // The day the vote closes, while it is ahead.
    // In a secret vote the card never knows that this reader voted, so its words are true, and its requests the same, either way.
    const { closesAt, close, mode } = input.vote;
    if (closesAt && !isPast(closesAt, input.now)) {
      const date = format.time(closesAt);
      if (mode === 'secret') return line(t('council.e.secretOpenUntil', 'Secret vote, open until {date}.', { date }), false, closesAt);
      if (close === 'fixed') return line(t('council.e.turnVoteBefore', 'Your turn: vote before {date}.', { date }), true, closesAt);
      if (close === 'advisory') return line(t('council.e.turnVotePlanned', 'Your turn: vote. Planned to close {date}.', { date }), true, closesAt);
    }
    return line(t('pathway.nowNext.turnVote', 'Your turn: give hearts to the solutions you want.'), true);
  }
  // A vote the reader has answered, or cannot answer: its closing time still counts for "Coming up".
  const { closesAt } = input.vote;
  const ahead = input.stage === 'vote' && closesAt && !isPast(closesAt, input.now) && !(input.vote.mode === 'secret' && input.vote.listMade === false) ? closesAt : null;
  const nextLine: Msg | undefined = row?.disabledReason ?? view.status.find((m) => !COUNT_KEYS.has(m.key));
  if (nextLine) return line(openWithCapital(msgText(t, tn, nextLine), input.short), false, ahead);
  return ahead || secret ? line('', false, ahead) : null;
}
