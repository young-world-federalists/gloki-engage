import React from 'react';
import styles from './vote.module.scss';

interface NoticeProps {
  icon: React.ReactNode;
  /** Translated; an h2. */
  title: string;
  children: React.ReactNode;
  /** What the person can do next. */
  actions?: React.ReactNode;
}

/** A whole screen that says why there is nothing to vote on here, and what to do next. */
const Notice: React.FC<NoticeProps> = ({ icon, title, children, actions }) => (
  <section className={styles.notice} role="status">
    <span className={styles.noticeIcon} aria-hidden>{icon}</span>
    <h2 className={styles.title}>{title}</h2>
    <div className={styles.prose}>{children}</div>
    {actions && <div className={styles.actions}>{actions}</div>}
  </section>
);

export default Notice;
