import React from 'react';
import clsx from 'clsx';
import { useT } from '../../i18n';
import styles from './LoadingState.module.scss';

export interface LoadingStateProps {
  /** inline = a small spinner and the label on one line; cards = `count` quiet card outlines. Default 'inline'. */
  variant?: 'inline' | 'cards';
  /** Cards only. Default 3. */
  count?: number;
  /** Default: t('common.loading', 'Loading…'). Always present for screen readers. */
  label?: string;
  className?: string;
}

/**
 * The one loading look. Flat: no shimmer (and nothing to stop for reduced
 * motion beyond the spinner, which the global reduced-motion rule already stills).
 */
const LoadingState: React.FC<LoadingStateProps> = ({ variant = 'inline', count = 3, label, className }) => {
  const t = useT();
  const text = label ?? t('common.loading', 'Loading…');
  if (variant === 'cards') {
    const n = Math.max(1, Math.min(12, Math.floor(count) || 1));
    return (
      <div role="status" className={clsx(styles.cards, className)}>
        <span className={styles.srOnly}>{text}</span>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className={styles.card} aria-hidden="true" />
        ))}
      </div>
    );
  }
  return (
    <div role="status" className={clsx(styles.inline, className)}>
      <span className={styles.spinner} aria-hidden="true" />
      {text}
    </div>
  );
};

export default LoadingState;
