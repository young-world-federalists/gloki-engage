import React from 'react';
import styles from './ErrorBoundary.module.scss';
import { translate, getStoredLocale } from '../../i18n';
import type { Locale } from '../../i18n';
import { reloadNow, updateState } from '../../services/appUpdate';

interface ErrorBoundaryProps {
  fallbackMessage?: string;
  /** Active locale for the boundary's own chrome; defaults to the persisted locale. */
  locale?: Locale;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Component error:', error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      const locale = this.props.locale ?? getStoredLocale();
      // The site was published again while this page was open (services/appUpdate.ts):
      // the part that failed is a file that no longer exists, so "Try again" cannot
      // work. Either the page is reloading by itself, or the person is asked to.
      const update = updateState();
      if (update === 'reloading') {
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
              {(update !== 'stale' && this.props.fallbackMessage) ||
                translate(locale, 'errorBoundary.message', 'This part of the page did not load. What you sent before is not affected.')}
            </p>
            {update === 'stale' ? (
              <button className={styles.retryButton} onClick={reloadNow}>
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
