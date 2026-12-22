import React from 'react';
import clsx from 'clsx';
import PersonFigure from './PersonFigure';
import styles from './PeopleCount.module.scss';

export interface PeopleCountProps {
  /** People in the whole. */
  total: number;
  /** How many are counted (voted, verified, backing). Includes you when youState is 'in'. */
  solid: number;
  /** If given, the first figure is you, in blue (solid when 'in', outline when 'notYet'). You are part of total. */
  youState?: 'in' | 'notYet';
  /** Figure width. Default 12 on a page; use 10 inside a card. */
  size?: 10 | 12;
  /**
   * The full translated sentence, for example "16 of 19 members have voted".
   * With a label the crowd is one image with that name. Without one it is hidden
   * from assistive tech, and the same fact must be in text beside it.
   */
  label?: string;
  className?: string;
}

// The most people drawn one by one. Above this the component draws nothing: show the number.
const PEOPLE_COUNT_MAX = 100;

/**
 * A counted crowd, one figure per person, in groups of ten: two groups to a row
 * where there is room, one where there is not. Order: you first (when youState is given), then the others who are
 * counted, then open places. Never scaled: above 100 people it renders nothing.
 */
const PeopleCount: React.FC<PeopleCountProps> = ({ total, solid, youState, size = 12, label, className }) => {
  const whole = Math.floor(total);
  if (!Number.isFinite(whole) || whole < 1 || whole > PEOPLE_COUNT_MAX) return null;
  const counted = Math.max(0, Math.min(whole, Math.floor(solid) || 0));
  const hasYou = youState !== undefined;
  const others = whole - (hasYou ? 1 : 0);
  const solidOthers = Math.max(0, Math.min(others, counted - (youState === 'in' ? 1 : 0)));

  const figures: React.ReactNode[] = [];
  if (hasYou) {
    figures.push(
      <PersonFigure
        key="you"
        state={youState === 'in' ? 'in' : 'notYet'}
        size={size}
        className={youState === 'in' ? undefined : styles.youOpen}
      />,
    );
  }
  for (let i = 0; i < others; i++) {
    figures.push(<PersonFigure key={i} state={i < solidOthers ? 'counted' : 'notYet'} size={size} />);
  }

  // Groups of ten, so a narrow row breaks between tens and not inside one.
  const tens: React.ReactNode[] = [];
  for (let i = 0; i < figures.length; i += 10) {
    tens.push(
      <span key={i} className={styles.ten}>
        {figures.slice(i, i + 10)}
      </span>,
    );
  }

  return (
    <div
      className={clsx(styles.crowd, className)}
      // Two tens to a row at most: 20 figures, 18 gaps of 4px, one of 10px.
      style={{ maxWidth: 20 * size + 82 }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {tens}
    </div>
  );
};

export default PeopleCount;
