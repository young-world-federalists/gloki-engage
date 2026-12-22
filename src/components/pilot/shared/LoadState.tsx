import React from 'react';
import { Banner, Button } from '../../shared';
import { useT } from '../../../i18n';
import { errorText } from './errorText';
import type { Loaded } from './useLoad';
import styles from './LoadState.module.scss';

interface LoadStateProps<T> {
  /** What `useLoad` answered. */
  state: Loaded<T>;
  /** Said beside the spinner, translated. Default "Loading…". */
  message?: string;
  /** Shown once there is an answer; a function gets it. */
  children?: React.ReactNode | ((data: T) => React.ReactNode);
}

/**
 * A read's spinner line, its error with "Try again", or its content. Content
 * already there stays while it is read again, and under the error if that fails.
 */
function LoadState<T>({ state, message, children }: LoadStateProps<T>) {
  const t = useT();
  const { data, error, loading, reload } = state;
  const waiting = loading && data === undefined;
  const ready = !waiting && (data !== undefined || error === undefined);
  return (
    <>
      {waiting && (
        <div className={styles.loading} role="status">
          <span className="loading-spinner-small" aria-hidden />
          <span>{message ?? t('pilot.shared.loading', 'Loading…')}</span>
        </div>
      )}
      {error !== undefined && (
        <Banner tone="error">
          <p className={styles.words}>{errorText(t, error)}</p>
          <Button variant="secondary" onClick={reload}>{t('pilot.shared.tryAgain', 'Try again')}</Button>
        </Banner>
      )}
      {ready && (typeof children === 'function' ? children(data as T) : children)}
    </>
  );
}

export default LoadState;
