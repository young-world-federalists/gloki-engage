import React from 'react';
import styles from './ContextCard.module.scss';

interface ContextCardProps {
  /** Item heading. Omit on pages whose header (h1) already carries the title. */
  title?: string;
  /** The item's summary/description. Line-clamped — the full text lives on the item's own page. */
  body?: string;
  /** Accessible name for the region (e.g. "The problem under discussion"). */
  ariaLabel?: string;
  /**
   * The title's element. Default `h2`; a card inside a sheet whose own title is
   * the h2 passes `h3`, and one that only quotes an item passes `p`.
   */
  titleAs?: 'h2' | 'h3' | 'p';
  /** How many lines of the body show before it is cut. Default 4. */
  lines?: number;
  className?: string;
}

/**
 * The item a sub-page or a writing sheet acts ON, kept visible so it never
 * disappears (DESIGN_SYSTEM §5 rule 11): the problem above a new cause, the
 * cause above a reply or a solution, the solution above a review. Purely
 * presentational: no interactivity, no data fetching. `title` is optional so a
 * page whose header already shows the title can pass body-only and avoid a
 * double-title. Renders nothing when it would be empty.
 */
const ContextCard: React.FC<ContextCardProps> = ({ title, body, ariaLabel, titleAs = 'h2', lines = 4, className }) => {
  if (!title && !body) return null;
  const Title = titleAs;
  return (
    <section
      className={`${styles.card}${className ? ` ${className}` : ''}`}
      aria-label={ariaLabel}
      style={{ '--context-lines': lines } as React.CSSProperties}
    >
      {title && <Title className={styles.title}>{title}</Title>}
      {body && <p className={styles.body}>{body}</p>}
    </section>
  );
};

export default ContextCard;
