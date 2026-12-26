import React from 'react';
import clsx from 'clsx';
import glokiIcon from '../../assets/gloki-icon.png';
import styles from './GlokiMark.module.scss';

/**
 * GlokiMark — Gloki's brand device: a person under a broadcast arc.
 *
 * By default it is the device alone, in brand blue, with no square round it
 * (Eston, 26 Dec 2026: "take the device out of the blue box, just have the blue
 * device next to the name"). It is drawn as SVG from the brand PNG's own shapes,
 * so it stays sharp at any size and takes a lighter blue in dark mode.
 *
 * `tile` keeps the app icon: the white device on the blue rounded square. Use it
 * only where the mark stands alone as the app's icon, never beside the wordmark.
 *
 * Decorative — `aria-hidden`, no name — it sits beside the "Gloki" wordmark, or
 * under a heading, which carries the name.
 */
interface GlokiMarkProps {
  /** Height in px. The device is narrower than it is tall; the tile is square. */
  size?: number;
  /** The app icon (blue square) instead of the device alone. */
  tile?: boolean;
  className?: string;
}

// The device's shapes, measured off the 650px brand PNG and moved to the origin.
// Two arcs (the broadcast above, the shoulders below) and the head between them.
const VIEW_W = 296;
const VIEW_H = 416;

const GlokiMark: React.FC<GlokiMarkProps> = ({ size = 24, tile = false, className }) => {
  if (tile) {
    return (
      <img
        src={glokiIcon}
        width={size}
        height={size}
        alt=""
        aria-hidden="true"
        className={className}
        style={{ display: 'block' }}
      />
    );
  }
  return (
    <svg
      className={clsx(styles.device, className)}
      width={Math.round((size * VIEW_W) / VIEW_H)}
      height={size}
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      aria-hidden="true"
      focusable="false"
    >
      <path d="M1 60A210 210 0 0 1 295 60V156A188 188 0 0 0 1 156Z" />
      <circle cx="148" cy="177" r="50.5" />
      <path d="M1 314A208 208 0 0 1 295 314V414A189 189 0 0 0 1 414Z" />
    </svg>
  );
};

export default GlokiMark;
