import React from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useT } from '../../../i18n';
import { paths, type RoundPhase, type RoundRef } from '../../../services/pilot';
import styles from './RoundSteps.module.scss';

/**
 * The round's three steps, on every page of a round: Write, Vote, Result. The
 * step a round has reached, and the ones before it, can be tapped, circle and
 * word together. Looks like the shared `Stepper`, whose word is not part of
 * its button.
 */
const RoundSteps: React.FC<{ roundRef: RoundRef; phase: RoundPhase }> = ({ roundRef, phase }) => {
  const t = useT();
  const current = phase === 'writing' ? 0 : phase === 'voting' ? 1 : 2;
  const steps = [
    { section: 'write', label: t('pilot.shared.step.write', 'Write') },
    { section: 'vote', label: t('pilot.shared.step.vote', 'Vote') },
    { section: 'result', label: t('pilot.shared.step.result', 'Result') },
  ] as const;
  return (
    <nav aria-label={t('pilot.shared.steps', 'Steps of this round')}>
      <ol className={styles.steps}>
        {steps.map(({ section, label }, i) => {
          const state = i < current ? 'done' : i === current ? 'now' : 'later';
          const words = state === 'done' ? t('pilot.shared.step.done', 'done')
            : state === 'now' ? t('pilot.shared.step.now', 'current step')
              : t('pilot.shared.step.later', 'not open yet');
          const inside = (
            <>
              <span className={styles.marker} aria-hidden>{state === 'done' ? <Check size={16} /> : i + 1}</span>
              <span className={styles.label} aria-hidden>{label}</span>
              <span className={styles.srOnly}>{`${label}, ${words}`}</span>
            </>
          );
          return (
            <li key={section} className={clsx(styles.step, styles[state])}>
              {i < steps.length - 1 && <span className={styles.connector} aria-hidden />}
              {state === 'later' ? <span className={styles.target}>{inside}</span> : (
                <Link className={styles.target} to={paths.roundPath(roundRef, section)} aria-current={state === 'now' ? 'step' : undefined}>
                  {inside}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default RoundSteps;
