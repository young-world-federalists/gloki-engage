import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Stepper } from '../../shared';
import { useT } from '../../../i18n';
import { paths, type RoundPhase, type RoundRef } from '../../../services/pilot';

/**
 * The round's three steps, on every page of a round: Write, Vote, Result. The
 * step a round has reached, and the ones before it, can be tapped.
 */
const RoundSteps: React.FC<{ roundRef: RoundRef; phase: RoundPhase }> = ({ roundRef, phase }) => {
  const t = useT();
  const navigate = useNavigate();
  const current = phase === 'writing' ? 0 : phase === 'voting' ? 1 : 2;
  const sections = ['write', 'vote', 'result'] as const;
  return (
    <nav aria-label={t('pilot.shared.steps', 'Steps of this round')}>
      <Stepper
        steps={[
          { label: t('pilot.shared.step.write', 'Write') },
          { label: t('pilot.shared.step.vote', 'Vote') },
          { label: t('pilot.shared.step.result', 'Result') },
        ]}
        current={current}
        onStepClick={(i) => navigate(paths.roundPath(roundRef, sections[i]))}
      />
    </nav>
  );
};

export default RoundSteps;
