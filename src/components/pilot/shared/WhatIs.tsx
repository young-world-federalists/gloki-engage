import React from 'react';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import styles from './WhatIs.module.scss';

interface WhatIsProps {
  /** The question a newcomer would ask, translated. */
  question: string;
  /** The answer, a few short sentences. */
  children: React.ReactNode;
  className?: string;
}

/** A word explained where it appears: the question is a line to tap, the answer opens under it. */
const WhatIs: React.FC<WhatIsProps> = ({ question, children, className }) => (
  <details className={clsx(styles.box, className)}>
    <summary className={styles.question}>
      <span>{question}</span>
      <ChevronDown size={18} aria-hidden className={styles.chevron} />
    </summary>
    <div className={styles.answer}>{children}</div>
  </details>
);

export default WhatIs;
