import React, { useEffect, useId, useRef } from 'react';
import styles from './vote.module.scss';

interface StepFrameProps {
  /** Translated; an h2. */
  title: string;
  /** "Step 2 of 4", translated. */
  progress?: string;
  /** Stands above the title and is read with it: which ballot this is. */
  kicker?: React.ReactNode;
  /** The person came here from another step: bring it into view and into focus. */
  arrive: boolean;
  children: React.ReactNode;
}

/** One step of the visit. Give each step its own `key`, so that it arrives anew. */
const StepFrame: React.FC<StepFrameProps> = ({ title, progress, kicker, arrive, children }) => {
  const id = useId();
  const frame = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!arrive) return;
    frame.current?.scrollIntoView({ block: 'start' });
    frame.current?.focus({ preventScroll: true });
    // Once, when the step opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <section ref={frame} tabIndex={-1} aria-labelledby={kicker ? `${id}-kicker ${id}` : id} className={styles.step}>
      <div>
        {progress && <p className={styles.progress}>{progress}</p>}
        {kicker && <div id={`${id}-kicker`} className={styles.kicker}>{kicker}</div>}
        <h2 id={id} className={styles.title}>{title}</h2>
      </div>
      {children}
    </section>
  );
};

export default StepFrame;
