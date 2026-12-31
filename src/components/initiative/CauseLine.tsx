import React from 'react';
import clsx from 'clsx';
import { useT } from '../../i18n';
import { solutionAnswer } from '../../services/pathway/solutionFields';
import { causeLineText } from './causeLineText';
import styles from './CauseLine.module.scss';

interface CauseLineProps {
  /** What the solution stores: a cause's id, `other:` and a reason, or '' or undefined when it answers none. */
  causeId?: string;
  /** The cause's text, when the caller's list of causes still holds it. Absent when its writer deleted it. */
  causeText?: string;
  /**
   * No longer shown (a cause's place moves with every agreement, and a solution
   * does not change with it). Kept so the callers' props stay as they are.
   */
  causeRank?: number | null;
  /**
   * Whether the caller's list of causes has loaded. Until it has, a cause it
   * cannot find shows nothing: "not loaded yet" is not "deleted". Default true.
   */
  causesLoaded?: boolean;
  /** Show the whole cause, not two lines of it (the result page). */
  full?: boolean;
  className?: string;
}

/**
 * What a solution answers, one line on a solution, a ballot row and the result
 * (the words are in causeLineText.ts): "Answers: {cause}", cut at two lines
 * with the whole text as a tooltip unless `full`; "Answers something else: …"
 * with its writer's reason, never cut, because a phone has no tooltip; "Answers a
 * cause its writer deleted." when the cause is gone; or one quiet line when it
 * answers no cause.
 */
const CauseLine: React.FC<CauseLineProps> = ({ causeId, causeText, causesLoaded = true, full = false, className }) => {
  const t = useT();

  const text = causeLineText(t, { causeId, causeText, causesLoaded });
  if (text === null) return null;

  const { kind } = solutionAnswer(causeId);
  const ownText = kind === 'cause' && !!causeText;
  const cut = ownText && !full;
  const look = cut ? styles.text : ownText || kind === 'other' ? styles.whole : styles.quiet;

  return (
    <div className={clsx(styles.causeLine, className)}>
      <p className={look} title={cut ? causeText : undefined}>{text}</p>
    </div>
  );
};

export default CauseLine;
