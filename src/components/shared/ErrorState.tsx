import React, { useLayoutEffect, useRef } from 'react';
import clsx from 'clsx';
import { CloudOff } from 'lucide-react';
import Button from './Button';
import { useT } from '../../i18n';
import styles from './ErrorState.module.scss';

export interface ErrorStateProps {
  /** Default: t('common.errorTitle', 'Something went wrong'). */
  title?: string;
  /** Plain words for the person. Never a raw exception text. */
  message?: string;
  /** Shows a secondary button. */
  onRetry?: () => void;
  /** Default: t('common.retry', 'Try again'). */
  retryLabel?: string;
  /** Inline in a card: no border, no padding. */
  compact?: boolean;
  className?: string;
}

/**
 * Something did not load or did not save. Left aligned, announced as an alert.
 * The one error look: use it for every failed load, with a way to try again
 * where trying again can help.
 */
const ErrorState: React.FC<ErrorStateProps> = ({ title, message, onRetry, retryLabel, compact, className }) => {
  const t = useT();
  const rootRef = useRef<HTMLDivElement>(null);
  // "Try again" usually replaces this card with a loading line. If focus was on
  // the button, it would drop to the top of the page: hand it to the page's
  // <main> instead, so a keyboard or screen reader user stays where they were.
  useLayoutEffect(() => {
    const root = rootRef.current;
    return () => {
      if (root && root.contains(document.activeElement)) {
        document.getElementById('main')?.focus({ preventScroll: true });
      }
    };
  }, []);
  return (
    <div ref={rootRef} role="alert" className={clsx(styles.error, compact && styles.compact, className)}>
      <CloudOff size={24} aria-hidden className={styles.icon} />
      <div className={styles.words}>
        <p className={styles.title}>{title ?? t('common.errorTitle', 'Something went wrong')}</p>
        {message && <p className={styles.message}>{message}</p>}
        {onRetry && (
          <Button variant="secondary" size="sm" onClick={onRetry} className={styles.retry}>
            {retryLabel ?? t('common.retry', 'Try again')}
          </Button>
        )}
      </div>
    </div>
  );
};

export default ErrorState;
