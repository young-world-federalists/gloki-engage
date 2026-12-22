import React from 'react';
import clsx from 'clsx';
import styles from './EmptyState.module.scss';

interface EmptyStateProps {
  /** A lucide icon node, e.g. <Inbox size={32} />. Rendered in soft ink. */
  icon?: React.ReactNode;
  title: string;
  message?: string;
  /** CTA, usually a <Button>. */
  action?: React.ReactNode;
  /** Tighter vertical padding for use inside cards/cards rows. */
  compact?: boolean;
  /** The title's heading level. Default 2; pass 3 inside a section that has its own h2. */
  headingLevel?: 2 | 3;
  className?: string;
}

/**
 * Empty or zero-data placeholder. Left aligned like the rest of the sheet (a
 * hero that wants it centred passes a className with text-align: center and
 * align-items: center). The title is a real heading. Pass translated strings.
 */
const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, message, action, compact, headingLevel = 2, className }) => {
  const Heading = headingLevel === 3 ? 'h3' : 'h2';
  return (
    <div className={clsx(styles.empty, compact && styles.compact, className)}>
      {icon && <div className={styles.icon}>{icon}</div>}
      <Heading className={styles.title}>{title}</Heading>
      {message && <p className={styles.message}>{message}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
};

export default EmptyState;
