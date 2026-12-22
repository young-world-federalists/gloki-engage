// One line for an issue's card (PLAN.md 5.2 W1-B): "Your turn: …" when the
// reader can act, else what comes next, else nothing. A view over progress()
// for a card: it reads the issue only once the card is near the screen, and
// then at most the reader's own answer (Problem) or an open vote's ballots.
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../../i18n';
import { progress } from '../../../services/pathway/progress';
import { nextStep } from '../../../services/pathway/moveEffects';
import { msgText } from '../../../services/pathway/progressMessages';
import type { Msg, NowNextLineProps } from '../../../types/pathway';
import { useProgressInput } from './useProgressInput';
import styles from './nowNext.module.scss';

// Counts are the box's; a card's line says what comes next.
const COUNT_KEYS = new Set([
  'pathway.box.problemSeconded', 'pathway.box.problemSecondedMet', 'pathway.box.causesCount', 'pathway.box.causesNone',
  'pathway.box.solutionsCount', 'pathway.box.onBallot', 'pathway.box.voteVoted', 'pathway.box.voteVotedRoll',
]);

function Line({ issueId, communityId }: NowNextLineProps) {
  const { t, tn } = useI18n();
  const state = useProgressInput(issueId, communityId, { light: true });
  const { input, format } = state;
  if (state.status !== 'ready' || !input || input.stage === 'mandate') return null;
  const view = progress(input, format);
  const next = nextStep(input.stage);

  let text: string | null;
  const row = view.authorRow;
  if (row?.move && !row.disabledReason && next) {
    text = t('pathway.nowNext.turnMove', 'Your turn: move it to {next}.', { next: format.stage(next) });
  } else if (view.action === 'second' && input.me.seconded === null) {
    text = t('pathway.nowNext.turnSecond', 'Your turn: second it, or say it is not for you.');
  } else if (view.action === 'addCause') {
    text = t('pathway.nowNext.turnCause', 'Your turn: add a cause, or agree with one.');
  } else if (view.action === 'addSolution') {
    text = t('pathway.nowNext.turnSolution', 'Your turn: add a solution, or back one.');
  } else if (view.action === 'toBallot') {
    text = t('pathway.nowNext.turnVote', 'Your turn: give hearts to the solutions you want.');
  } else {
    const nextLine: Msg | undefined = row?.disabledReason ?? view.status.find((m) => !COUNT_KEYS.has(m.key));
    text = nextLine ? msgText(t, tn, nextLine) : null;
  }
  return text ? <p className={styles.line}>{text}</p> : null;
}

/** The line, read only once the card comes near the screen. */
export default function NowNextLine(props: NowNextLineProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (near || !holder.current) return undefined;
    const watch = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setNear(true);
    }, { rootMargin: '200px 0px' });
    watch.observe(holder.current);
    return () => watch.disconnect();
  }, [near]);
  return <div ref={holder}>{near && <Line {...props} />}</div>;
}
