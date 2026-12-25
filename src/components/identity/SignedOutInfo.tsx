import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import AboutPage from './AboutPage';
import KeepsPage from './KeepsPage';
import SignedOutTop from './SignedOutTop';
import styles from './SignedOutInfo.module.scss';

/**
 * About and "What Gloki keeps" for a visitor who is not signed in: the same
 * page as inside the app, under the brand row of the sign-in page. "Back" is a
 * step back, so an invitation in the address before it is still there.
 */
const SignedOutInfo: React.FC<{ page: 'about' | 'keeps' }> = ({ page }) => {
  const t = useT();
  const navigate = useNavigate();
  const title = page === 'about' ? t('about.title', 'About Gloki') : t('council.c.keeps.title', 'What Gloki keeps');

  useEffect(() => {
    document.title = `${title} | Gloki`;
    window.scrollTo(0, 0);
    return () => {
      document.title = 'Gloki';
    };
  }, [title]);

  // Opened from a link there is no step to go back to: then the sign-in page.
  const back = () => {
    if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
    else navigate('/');
  };

  return (
    <div className={styles.page}>
      <SignedOutTop />
      <main id="main" className={styles.wrap}>
        <Button variant="ghost" leftIcon={<ArrowLeft size={18} />} onClick={back} className={styles.back}>
          {t('common.back', 'Back')}
        </Button>
        <h1 className={styles.h1}>{title}</h1>
        {page === 'about' ? <AboutPage /> : <KeepsPage />}
      </main>
    </div>
  );
};

export default SignedOutInfo;
