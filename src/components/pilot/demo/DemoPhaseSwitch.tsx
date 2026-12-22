import React, { useState } from 'react';
import { FlaskConical } from 'lucide-react';
import { Button } from '../../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { getDemoPhase, resetDemoRound, setDemoPhase, type DemoPhase } from '../../../services/demo/pilot';
import styles from './DemoPhaseSwitch.module.scss';

/**
 * Steps a presenter through the sample round (docs/PILOT.md; W3). Demo mode
 * only (`result` is counted and not yet published): the round's layout mounts it there and nowhere else. Moves the sample
 * round in this browser, then has the layout read it again.
 */
const DemoPhaseSwitch: React.FC = () => {
  const t = useT();
  const { reload, reloadBallots } = useRound();
  const [busy, setBusy] = useState(false);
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

  const move = async (change: () => void) => {
    setBusy(true);
    try {
      change();
      await Promise.all([reload(), reloadBallots()]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.root} role="group" aria-labelledby="pilot-demo-phase" aria-busy={busy}>
      <p id="pilot-demo-phase" className={styles.title}>
        <FlaskConical size={16} aria-hidden />
        {t('pilot.demo.title', 'Sample round: jump to')}
      </p>
      <div className={styles.row}>
        {phases.map(({ value, label }) => (
          <Button
            key={value}
            variant={value === current ? 'secondary' : 'ghost'}
            aria-pressed={value === current}
            className={styles.phase}
            onClick={() => void move(() => setDemoPhase(value))}
          >
            {label}
          </Button>
        ))}
        <Button variant="ghost" className={styles.phase} onClick={() => void move(resetDemoRound)}>
          {t('pilot.demo.reset', 'Start over')}
        </Button>
      </div>
    </div>
  );
};

export default DemoPhaseSwitch;
