import React, { useEffect, useId, useRef } from 'react';
import styles from './vote.module.scss';

interface StepFrameProps {
  /** Translated; an h2. */
  title: string;
  /** "Step 2 of 4", translated. */
  progress?: string;
  /** The person came here from another step: bring it into view and into focus. */
  arrive: boolean;
  children: React.ReactNode;
}

/** One step of the visit. Give each step its own `key`, so that it arrives anew. */
const StepFrame: React.FC<StepFrameProps> = ({ title, progress, arrive, children }) => {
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
    <section ref={frame} tabIndex={-1} aria-labelledby={id} className={styles.step}>
      <div>
        {progress && <p className={styles.progress}>{progress}</p>}
        <h2 id={id} className={styles.title}>{title}</h2>
      </div>
      {children}
    </section>
  );
};

export default StepFrame;
