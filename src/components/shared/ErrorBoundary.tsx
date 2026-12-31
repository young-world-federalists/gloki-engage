import React from 'react';
import styles from './ErrorBoundary.module.scss';
import { translate, getStoredLocale } from '../../i18n';
import type { Locale } from '../../i18n';
import { isMissingPart, onPageBack, onPageMissing, onUpdateState, reloadNow, updateState } from '../../services/appUpdate';

interface ErrorBoundaryProps {
  fallbackMessage?: string;
  /** Active locale for the boundary's own chrome; defaults to the persisted locale. */
  locale?: Locale;
  /** Round a small part of a page (a dialog): the page is still there, so it is never reloaded by itself. */
  part?: boolean;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  /** The reload was pressed: waiting for the site, or it did not answer. */
  reload?: 'asking' | 'failed';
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
    if (!this.props.part && isMissingPart(error)) onPageMissing();
  }

  stopListening?: () => void;

  componentDidMount() {
    this.stopListening = onUpdateState(() => {
      if (this.state.hasError) this.forceUpdate();
    });
    window.addEventListener('popstate', this.handleBack);
  }

  componentWillUnmount() {
    this.stopListening?.();
    window.removeEventListener('popstate', this.handleBack);
    if (this.isPageMissing()) onPageBack();
  }

  isPageMissing = () => !this.props.part && this.state.hasError && isMissingPart(this.state.error);

  // Back from a page that did not load: the page before it is still in memory.
  handleBack = () => {
    if (!this.isPageMissing()) return;
    onPageBack();
    this.setState({ hasError: false, error: null, reload: undefined });
  };

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = async () => {
    this.setState({ reload: 'asking' });
    if (!(await reloadNow())) this.setState({ reload: 'failed' });
  };

  renderMissing(locale: Locale) {
    const update = updateState();
    const { reload } = this.state;
    if (reload !== 'asking' && (update === 'reloading' || update === 'checking')) {
      return (
        <div className="loading-container">
          <div className="loading-spinner"></div>
          <p>{translate(locale, 'common.loading', 'Loading…')}</p>
        </div>
      );
    }
    const offline = update === 'offline' || reload === 'failed';
    const canGoBack = !this.props.part && ((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0;
    return (
      <div className={styles.errorContainer}>
        <div className={styles.errorContent}>
          <h3 className={styles.errorTitle}>
            {offline
              ? translate(locale, 'update.offlineTitle', 'No connection')
              : translate(locale, 'common.errorTitle', 'Something went wrong')}
          </h3>
          <p className={styles.errorMessage} role="status">
            {reload === 'failed'
              ? translate(locale, 'update.stillOffline', 'There is still no connection. Try again in a moment.')
              : offline
                ? translate(locale, 'update.offline', 'This part of Gloki did not load. Check your connection, then reload the page. What you sent before is not affected.')
                : translate(locale, 'errorBoundary.message', 'This part of the page did not load. What you sent before is not affected.')}
          </p>
          <div className={styles.errorActions}>
            <button className={styles.retryButton} onClick={this.handleReload} aria-disabled={reload === 'asking' || undefined}>
              {reload === 'asking' ? translate(locale, 'common.loading', 'Loading…') : translate(locale, 'update.reload', 'Reload the page')}
            </button>
            {canGoBack && (
              <button className={styles.backButton} onClick={() => window.history.back()}>
                {translate(locale, 'common.back', 'Back')}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  render() {
    if (this.state.hasError) {
      const locale = this.props.locale ?? getStoredLocale();
      // A part of the app that did not load (services/appUpdate.ts): the browser and
      // React remember the failure, so "Try again" cannot work, only a reload can.
      if (isMissingPart(this.state.error)) return this.renderMissing(locale);
      return (
        <div className={styles.errorContainer}>
          <div className={styles.errorContent}>
            <h3 className={styles.errorTitle}>{translate(locale, 'common.errorTitle', 'Something went wrong')}</h3>
            <p className={styles.errorMessage}>
              {this.props.fallbackMessage ||
                translate(locale, 'errorBoundary.message', 'This part of the page did not load. What you sent before is not affected.')}
            </p>
            <button className={styles.retryButton} onClick={this.handleRetry}>
              {translate(locale, 'common.retry', 'Try again')}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
