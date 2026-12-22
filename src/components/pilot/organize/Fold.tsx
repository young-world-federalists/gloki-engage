import React from 'react';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import styles from './organize.module.scss';

interface FoldProps {
  /** The line that is always there, translated. */
  title: React.ReactNode;
  /** A quieter line under it. */
  note?: React.ReactNode;
  open?: boolean;
  children: React.ReactNode;
}

/** A line that opens to show more, for the long parts of the organizer's page. */
const Fold: React.FC<FoldProps> = ({ title, note, open, children }) => (
  <details className={styles.fold} open={open}>
    <summary className={styles.foldHead}>
      <span className={styles.foldWords}>
        <span className={styles.foldTitle}>{title}</span>
        {note != null && <span className={styles.foldNote}>{note}</span>}
      </span>
      <ChevronDown size={20} aria-hidden className={styles.foldArrow} />
    </summary>
    <div className={clsx(styles.foldBody, styles.stack)}>{children}</div>
  </details>
);

export default Fold;
