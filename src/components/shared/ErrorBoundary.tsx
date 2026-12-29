import React from 'react';
import styles from './ErrorBoundary.module.scss';
import { translate, getStoredLocale } from '../../i18n';
import type { Locale } from '../../i18n';
import { onUpdateState, reloadNow, updateState } from '../../services/appUpdate';

interface ErrorBoundaryProps {
  fallbackMessage?: string;
  /** Active locale for the boundary's own chrome; defaults to the persisted locale. */
  locale?: Locale;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  /** The person pressed Reload and the site did not answer. */
  stillNone: boolean;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null, stillNone: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error, stillNone: false };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Component error:', error, info.componentStack);
  }

  // The site is asked before it is known why a part did not load (services/appUpdate.ts): draw the answer when it comes.
  private stopListening?: () => void;
  componentDidMount() {
    this.stopListening = onUpdateState(() => this.state.hasError && this.forceUpdate());
  }
  componentWillUnmount() {
    this.stopListening?.();
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, stillNone: false });
  };

  handleReload = async () => {
    this.setState({ stillNone: false });
    if (!(await reloadNow())) this.setState({ stillNone: true });
  };

  render() {
    if (this.state.hasError) {
      const locale = this.props.locale ?? getStoredLocale();
      // The site was published again while this page was open (services/appUpdate.ts):
      // the part that failed is a file that no longer exists, so "Try again" cannot
      // work. Either the page is reloading by itself, or the person is asked to. The same
      // when the connection dropped: React keeps a failed part as failed until a reload.
      const update = updateState();
      const needsReload = update === 'stale' || update === 'offline';
      if (update === 'reloading' || update === 'checking') {
        return (
          <div className="loading-container">
            <div className="loading-spinner"></div>
            <p>{translate(locale, 'common.loading', 'Loading…')}</p>
          </div>
        );
      }
      return (
        <div className={styles.errorContainer}>
          <div className={styles.errorContent}>
            <h3 className={styles.errorTitle}>{translate(locale, 'common.errorTitle', 'Something went wrong')}</h3>
            <p className={styles.errorMessage}>
              {(!needsReload && this.props.fallbackMessage) ||
                translate(locale, 'errorBoundary.message', 'This part of the page did not load. What you sent before is not affected.')}
            </p>
            {needsReload && this.state.stillNone && (
              <p className={styles.errorMessage} role="status">
                {translate(locale, 'update.offline.still', 'Still no connection. Try again in a moment.')}
              </p>
            )}
            {needsReload ? (
              <button className={styles.retryButton} onClick={() => void this.handleReload()}>
                {translate(locale, 'update.reload', 'Reload the page')}
              </button>
            ) : (
              <button className={styles.retryButton} onClick={this.handleRetry}>
                {translate(locale, 'common.retry', 'Try again')}
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
