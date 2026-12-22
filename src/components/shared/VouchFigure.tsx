import React from 'react';
import clsx from 'clsx';
import { PERSON_BODY, PERSON_HEAD } from './personShape';
import styles from './VouchFigure.module.scss';

export interface VouchFigureProps {
  /** Vouches you have (0 to 4, clamped). Pass real data only. */
  received: number;
  /** How many vouches verify you. Default 1 (true today). Open places beyond it are still drawn. */
  required?: number;
  /** You are blue when true, an outline when false. Default: received >= required. */
  verified?: boolean;
  /** Full translated sentence. With it: role="img" + aria-label. Without: aria-hidden, and say the same in text beside it. */
  label?: string;
  className?: string;
}

// Four places around you, then a line from each one who has vouched.
const PLACES: Array<[number, number]> = [
  [122, 8],
  [170, 8],
  [122, 120],
  [170, 120],
];
const YOU: [number, number] = [146, 64];
const LINES: Array<[number, number, number, number]> = [
  [149.3, 68.4, 137.9, 41.8],
  [162.7, 68.4, 174.1, 41.8],
  [149.3, 99.6, 137.9, 126.2],
  [162.7, 99.6, 174.1, 126.2],
];

const Person: React.FC<{ at: [number, number]; solid: boolean }> = ({ at, solid }) => (
  <g transform={`translate(${at[0]} ${at[1]})`} className={solid ? styles.in : styles.notYet}>
    <circle cx={PERSON_HEAD.cx} cy={PERSON_HEAD.cy} r={PERSON_HEAD.r} />
    <path d={PERSON_BODY} />
  </g>
);

/**
 * You in the middle, up to four people around you, a blue line from each one who
 * has vouched for you. People who have vouched are blue (they are in); open
 * places are outlines. You turn blue when you are verified.
 */
const VouchFigure: React.FC<VouchFigureProps> = ({ received, required = 1, verified, label, className }) => {
  const got = Math.max(0, Math.min(4, Math.floor(received) || 0));
  const isVerified = verified ?? got >= required;
  return (
    <svg
      className={clsx(styles.vouch, className)}
      viewBox="118 4 76 160"
      width="84"
      height="177"
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {LINES.slice(0, got).map(([x1, y1, x2, y2], i) => (
        <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className={styles.line} />
      ))}
      {PLACES.map((at, i) => (
        <Person key={i} at={at} solid={i < got} />
      ))}
      <Person at={YOU} solid={isVerified} />
    </svg>
  );
};

export default VouchFigure;
