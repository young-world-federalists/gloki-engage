import React, { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Check, Circle, Loader2 } from 'lucide-react';
import styles from './WaitSteps.module.scss';

interface WaitStepsProps {
  /** Every step, in order, in the reader's language. */
  steps: readonly string[];
  /** The step under way now, by its place in `steps`. */
  at: number;
  /** One line above the steps: what to do meanwhile (keep the page open). */
  note: string;
}

/** Minutes and seconds since `from`, as m:ss. */
const sinceText = (from: number, now: number): string => {
  const s = Math.max(0, Math.floor((now - from) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The time spent on the step under way: a new clock for each step (keyed by the step). */
const StepClock: React.FC = () => {
  const [from] = useState(() => Date.now());
  const [now, setNow] = useState(from);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return <span className={styles.time} aria-hidden>{sinceText(from, now)}</span>;
};

/**
 * A wait that takes real steps: each step as it is done, the time spent on the
 * one under way (so a long step shows it is still going), and nothing made up.
 * While it shows, the browser asks before the page is closed or reloaded, and
 * the screen is kept awake where the browser allows: a phone that locks pauses
 * the page and its requests.
 */
const WaitSteps: React.FC<WaitStepsProps> = ({ steps, at, note }) => {
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    // A screen wake lock is let go by the browser whenever the page is hidden: asked for again on return.
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const hold = () => {
      if (gone || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      navigator.wakeLock.request('screen').then(
        (l) => { if (gone) void l.release(); else lock = l; },
        () => {},
      );
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      gone = true;
      window.removeEventListener('beforeunload', ask);
      document.removeEventListener('visibilitychange', hold);
      void lock?.release().catch(() => {});
    };
  }, []);

  return (
    <div className={styles.wait}>
      <p className={styles.note}>{note}</p>
      <ol className={styles.steps}>
        {steps.map((step, i) => (
          <li key={step} className={clsx(i > at && styles.later)} aria-current={i === at ? 'step' : undefined}>
            {i < at ? <Check size={18} aria-hidden /> : i === at ? <Loader2 size={18} aria-hidden className={styles.spin} /> : <Circle size={18} aria-hidden />}
            {/* "…" belongs to the step under way only. */}
            <span className={styles.text}>{i === at ? step : step.replace(/\s*…$/, '')}</span>
            {i === at && <StepClock key={at} />}
          </li>
        ))}
      </ol>
      <p className={styles.srOnly} role="status">{steps[Math.min(Math.max(at, 0), steps.length - 1)]}</p>
    </div>
  );
};

export default WaitSteps;
