import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { ErrorState } from '../components/shared';
import { useT } from '../i18n';
import { errorKind, errorText } from '../services/errorText';
import cs from './Container.module.scss';
import styles from './PageUnreachable.module.scss';

/**
 * A real page whose data could not be reached (the node did not answer, the
 * connection dropped). Not a 404: the address may be right. Says so in plain
 * words and offers to try again.
 */
const PageUnreachable: React.FC<{ error?: unknown; onRetry: () => void }> = ({ error, onRetry }) => {
  const t = useT();
  const navigate = useNavigate();
  // Opened from outside the app there is no page before this one: home.
  const opened = useLocation().key === 'default';
  const title = t('error.pageUnreachable.title', 'We could not open this page');
  return (
    <div className={cs.container}>
      <AppHeader showBack onBack={() => (opened ? navigate('/') : navigate(-1))} title={title} titleVisuallyHidden />
      <main id="main" tabIndex={-1} className={cs.content}>
        <ErrorState
          className={styles.card}
          title={title}
          // No answer from the network: the forum's sentence. Anything else (signed
          // out, a closed window): the one plain sentence for that case.
          message={
            error === undefined || errorKind(error) === 'network'
              ? t('beta.forum.failed.body', 'Nothing you did caused this. Check your connection and try again.')
              : errorText(error, t)
          }
          onRetry={onRetry}
        />
      </main>
    </div>
  );
};

export default PageUnreachable;
