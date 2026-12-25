// The words of an issue card's last line (PLAN.md 5.2 W1-B): "Your turn: …"
// when the reader can act, else what comes next, else nothing. A view over
// progress() for a card. Mount it only once the card is near the screen: it
// reads the issue then (the shared snapshot and roles, and at most the
// reader's own answer at the Problem or an open vote's ballots).
import { useI18n } from '../../../i18n';
import { progress } from '../../../services/pathway/progress';
import { isPast, nextStep } from '../../../services/pathway/moveEffects';
import { msgText } from '../../../services/pathway/progressMessages';
import type { Msg } from '../../../types/pathway';
import { useIssueSnapshot } from '../../../hooks/useIssueSnapshot';
import { useProgressInput } from './useProgressInput';

// Counts are the box's; a card's line says what comes next.
const COUNT_KEYS = new Set([
  'pathway.box.problemSeconded', 'pathway.box.problemSecondedMet', 'pathway.box.causesCount', 'pathway.box.causesNone',
  'pathway.box.solutionsCount', 'pathway.box.onBallot', 'pathway.box.voteVoted', 'pathway.box.voteVotedRoll',
]);

/** The line for this reader, or null (nothing to say, not read yet, or the Mandate). */
export function useNowNextLine(issueId: string, communityId: string): string | null {
  const { t, tn } = useI18n();
  const state = useProgressInput(issueId, communityId, { light: true });
  const { input, format } = state;
  // The same shared reading useProgressInput uses: no request of its own.
  const { properties } = useIssueSnapshot(issueId);
  // A pilot round is an issue on the network, and nothing of the pathway applies to it.
  if (state.status === 'ready' && properties.pilot_round) {
    return t('council.f.issue.isRound', 'This is a round. It runs on its own page.');
  }
  if (state.status !== 'ready' || !input || input.stage === 'mandate') return null;
  const view = progress(input, format);
  const next = nextStep(input.stage);

  const row = view.authorRow;
  if (row?.move && !row.disabledReason && next) {
    return t('pathway.nowNext.turnMove', 'Your turn: move it to {next}.', { next: format.stage(next) });
  }
  if (view.action === 'second' && input.me.seconded === null) {
    return t('pathway.nowNext.turnSecond', 'Your turn: second it, or say it is not for you.');
  }
  if (view.action === 'addCause') return t('pathway.nowNext.turnCause', 'Your turn: add a cause, or agree with one.');
  if (view.action === 'addSolution') return t('pathway.nowNext.turnSolution', 'Your turn: add a solution, or back one.');
  if (view.action === 'toBallot') {
    // The day the vote closes, while it is ahead. A secret vote planned but not set up yet takes no ballots: no date.
    // In a secret vote the card never knows that this reader voted, so its words are true, and its requests the same, either way.
    const { closesAt, close, mode, listMade } = input.vote;
    if (closesAt && !isPast(closesAt, input.now) && !(mode === 'secret' && listMade === false)) {
      const date = format.time(closesAt);
      if (mode === 'secret') return t('council.e.secretOpenUntil', 'Secret vote, open until {date}.', { date });
      if (close === 'fixed') return t('council.e.turnVoteBefore', 'Your turn: vote before {date}.', { date });
      if (close === 'advisory') return t('council.e.turnVotePlanned', 'Your turn: vote. Planned to close {date}.', { date });
    }
    return t('pathway.nowNext.turnVote', 'Your turn: give hearts to the solutions you want.');
  }
  const nextLine: Msg | undefined = row?.disabledReason ?? view.status.find((m) => !COUNT_KEYS.has(m.key));
  return nextLine ? msgText(t, tn, nextLine) : null;
}
