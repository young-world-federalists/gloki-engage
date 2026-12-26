import React from 'react';
import clsx from 'clsx';
import { splitLead } from '../../utils/leadText';
import styles from './FactList.module.scss';

interface FactListProps {
  /** Translated sentences, each best as "Label: what it says." */
  lines: string[];
  /** Plain list (default) or one line per fact with no bullets, for a note under a button. */
  look?: 'bullets' | 'plain';
  className?: string;
  id?: string;
}

/**
 * Facts a reader needs before acting, one per line (26 Dec 2026, "walls of text"): the words
 * before a short colon in bold ink, the rest as a note. A sentence with no short label is
 * shown as it is. DESIGN_SYSTEM.md, "Text on a screen".
 */
const FactList: React.FC<FactListProps> = ({ lines, look = 'bullets', className, id }) => (
  <ul id={id} className={clsx(styles.list, look === 'plain' && styles.plain, className)}>
    {lines.map((line, i) => {
      const lead = splitLead(line);
      return (
        <li key={i}>
          {lead ? <><strong className={styles.lead}>{lead[0]}</strong>{lead[1]}</> : line}
        </li>
      );
    })}
  </ul>
);

export default FactList;
