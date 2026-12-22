import React from 'react';
import clsx from 'clsx';
import { PERSON_BODY, PERSON_HEAD } from './personShape';
import styles from './PersonFigure.module.scss';

export type PersonState = 'in' | 'counted' | 'notYet';

export interface PersonFigureProps {
  /** in = solid blue (you, or a person who is in); counted = solid ink; notYet = outline only. Default 'counted'. */
  state?: PersonState;
  /** Width in px, default 12. Height is always 2 x size. Use 8, 10, 12, 14, 18, 20 or 28. */
  size?: number;
  /** 'carrier' draws in ochre: a person carrying a mandate. Default 'member'. */
  hue?: 'member' | 'carrier';
  className?: string;
}

/**
 * One person. A figure counts people and nothing else: one figure is one person,
 * never a scaled crowd. Blue ('in') only for people the app knows are in (you,
 * verified, or who have acted). There are no grey figures.
 * Always aria-hidden: the words beside it carry the meaning.
 */
const PersonFigure: React.FC<PersonFigureProps> = ({ state = 'counted', size = 12, hue = 'member', className }) => (
  <svg
    className={clsx(styles.figure, styles[state], hue === 'carrier' && styles.carrier, className)}
    width={size}
    height={size * 2}
    viewBox="0 0 20 40"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx={PERSON_HEAD.cx} cy={PERSON_HEAD.cy} r={PERSON_HEAD.r} />
    <path d={PERSON_BODY} />
  </svg>
);

export default PersonFigure;
