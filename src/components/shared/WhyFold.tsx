import React from 'react';
import clsx from 'clsx';
import { ChevronDown } from 'lucide-react';
import { useT } from '../../i18n';
import styles from './WhyFold.module.scss';

interface WhyFoldProps {
  /** The reasons, read only by someone who asks. Translated. */
  children: React.ReactNode;
  /** Another question than "Why?", translated. */
  label?: string;
  className?: string;
}

/**
 * The reasons behind a notice, folded (26 Dec 2026, "walls of text"). The notice says what is
 * true and what to do; why it is so waits behind "Why?". Never put a fact here that a person
 * needs before they act. DESIGN_SYSTEM.md, "Text on a screen".
 */
const WhyFold: React.FC<WhyFoldProps> = ({ children, label, className }) => {
  const t = useT();
  return (
    <details className={clsx(styles.fold, className)}>
      <summary className={styles.summary}>
        <span>{label ?? t('pathway.shared.why', 'Why?')}</span>
        <ChevronDown size={16} className={styles.chev} aria-hidden />
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
};

export default WhyFold;
