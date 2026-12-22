import React from 'react';
import { GlokiMark, LanguageSwitcher } from '../../shared';
import styles from './PublicFrame.module.scss';

/**
 * The frame of a pilot page that works signed out (the invite, the public
 * result): the mark, the language switcher, one column. No menu, no bell, no
 * footer, nothing that needs a session. The page inside owns its `<h1>`.
 */
const PublicFrame: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className={styles.frame}>
    <header className={styles.bar}>
      <span className={styles.brand}>
        <GlokiMark size={28} />
        <span className={styles.wordmark}>Gloki</span>
      </span>
      <LanguageSwitcher />
    </header>
    <main id="main" tabIndex={-1} className={styles.main}>
      {children}
    </main>
  </div>
);

export default PublicFrame;
