import React from 'react';
import clsx from 'clsx';
import { useT } from '../../i18n';
import styles from './CauseLine.module.scss';

interface CauseLineProps {
  /** The cause the solution answers; '' or undefined when it answers none. */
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
  className?: string;
}

/**
 * The cause a solution answers, one line on a solution, a ballot row and the
 * mandate: "Answers: {cause}" (two lines at most, the whole text as a tooltip),
 * or "Answers a cause its writer deleted." when the cause is gone. A solution
 * that answers no cause says so in one quiet line.
 */
const CauseLine: React.FC<CauseLineProps> = ({ causeId, causeText, causesLoaded = true, className }) => {
  const t = useT();

  if (!causeId) {
    return (
      <div className={clsx(styles.causeLine, className)}>
        <p className={styles.quiet}>{t('causes.beforeRank', 'No cause named')}</p>
      </div>
    );
  }

  if (!causeText) {
    if (!causesLoaded) return null;
    return (
      <div className={clsx(styles.causeLine, className)}>
        <p className={styles.quiet}>{t('pathway.causes.answersDeleted', 'Answers a cause its writer deleted.')}</p>
      </div>
    );
  }

  return (
    <div className={clsx(styles.causeLine, className)}>
      <p className={styles.text} title={causeText}>
        {t('pathway.causes.answers', 'Answers: {cause}', { cause: causeText })}
      </p>
    </div>
  );
};

export default CauseLine;
