import React, { useId, useRef, useState } from 'react';
import { ChevronDown, FlaskConical } from 'lucide-react';
import { Button } from '../../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { research } from '../../../services/pilot';
import { getDemoPhase, resetDemoRound, setDemoPhase, VIEWER_NAME, type DemoPhase } from '../../../services/demo/pilot';
import { keptChanged } from '../reflect/kept';
import styles from './DemoPhaseSwitch.module.scss';

/**
 * Steps a presenter through the sample round (docs/PILOT.md; W3). Demo mode
 * only (`result` is counted and not yet published): the round's layout mounts it there and nowhere else. Moves the sample
 * round in this browser, then has the layout read it again. One line that says
 * where the round is; the steps open under it and close once one is chosen.
 */
const DemoPhaseSwitch: React.FC = () => {
  const t = useT();
  const { ref, reload, reloadBallots } = useRound();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLButtonElement>(null);
  const panel = useId();
  // Read at each render: sending a ballot, opening the count or publishing moves it too.
  const current = getDemoPhase();

  const phases: { value: DemoPhase; label: string }[] = [
    { value: 'writing', label: t('pilot.demo.phase.writing', 'Writing') },
    { value: 'voting', label: t('pilot.demo.phase.voting', 'Voting') },
    { value: 'voted', label: t('pilot.demo.phase.voted', 'Voted') },
    { value: 'counting', label: t('pilot.demo.phase.counting', 'Counting') },
    { value: 'result', label: t('pilot.demo.phase.result', 'Result') },
    { value: 'published', label: t('pilot.demo.phase.published', 'Published') },
  ];

  // The line stays when the steps go: focus goes there, and it says the new step.
  const close = () => {
    setOpen(false);
    line.current?.focus();
  };

  const move = async (change: () => void) => {
    setBusy(true);
    try {
      change();
      keptChanged();
      await Promise.all([reload(), reloadBallots()]);
    } finally {
      setBusy(false);
      close();
    }
  };

  return (
    <div
      className={styles.root}
      aria-busy={busy}
      onKeyDown={(e) => { if (open && e.key === 'Escape') close(); }}
    >
      <button
        ref={line}
        type="button"
        className={styles.line}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={() => setOpen(!open)}
      >
        <FlaskConical size={16} aria-hidden />
        <span className={styles.now}>
          {t('pilot.demo.now', 'Sample round: {phase}', { phase: phases.find((p) => p.value === current)?.label ?? '' })}
        </span>
        <ChevronDown size={18} aria-hidden className={styles.chevron} />
      </button>
      {open && (
        <div id={panel} className={styles.panel} role="group" aria-label={t('pilot.demo.jump', 'Jump to another step')}>
          <p className={styles.who}>
            {t('pilot.demo.who', 'You see it as {name}, an invented member who also organizes the round. Jump to another step:', { name: VIEWER_NAME })}
          </p>
          <div className={styles.row}>
            {phases.map(({ value, label }) => (
              <Button
                key={value}
                variant={value === current ? 'secondary' : 'ghost'}
                aria-pressed={value === current}
                className={styles.phase}
                onClick={() => void move(() => setDemoPhase(value, () => research.ballotOrder(ref)))}
              >
                {label}
              </Button>
            ))}
            <Button variant="ghost" className={styles.phase} onClick={() => void move(() => { resetDemoRound(); research.forgetResearch(ref); })}>
              {t('pilot.demo.reset', 'Start over')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default DemoPhaseSwitch;
