import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import { Button, PersonFigure } from '../components/shared';
import { useT } from '../i18n';
import { isBeta } from '../appMode';
import styles from './NotFound.module.scss';

/**
 * Catch-all 404 for unknown URLs (App.tsx `path="*"`). Minimal, kit-styled and
 * i18n'd: the global AppHeader (skip-link + brand + menu), a single in-content
 * <h1>, and one primary action back to Home (the forum, on the beta build). The global StageFooter still
 * renders beneath it. A page that knows more about what is missing passes its own
 * `title` and `body`.
 */
const NotFound: React.FC<{ title?: string; body?: string }> = ({ title, body }) => {
  const t = useT();
  const navigate = useNavigate();

  // The tab names the page. Runs after AppHeader's own title effect (a child).
  const tabTitle = title ?? t('notFound.title', 'Page not found');
  useEffect(() => {
    document.title = `${tabTitle} | Gloki`;
    return () => {
      document.title = 'Gloki';
    };
  }, [tabTitle]);

  return (
    <>
      <AppHeader />
      <main id="main" tabIndex={-1} className={styles.main}>
        <div className={styles.content}>
          <PersonFigure state="notYet" size={28} className={styles.icon} />
          <h1 className={styles.title}>{tabTitle}</h1>
          <p className={styles.body}>
            {body ?? t(
              'notFound.body',
              'We couldn’t find that page. It may have moved, or the link may be wrong.',
            )}
          </p>
          <div className={styles.action}>
            <Button size="lg" onClick={() => navigate('/')}>
              {/* The beta's home is the forum: say where the button goes. */}
              {isBeta ? t('beta.forum.open', 'Open the forum') : t('notFound.home', 'Back to home')}
            </Button>
          </div>
        </div>
      </main>
    </>
  );
};

export default NotFound;
