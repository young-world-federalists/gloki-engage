import React from 'react';
import { useT } from '../../../i18n';
import { research } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { Section } from '../shared';
import styles from './organize.module.scss';

/** What the organizer should know about the research part. Nothing when research is off: there is nothing to know then. */
const ResearchNote: React.FC = () => {
  const t = useT();
  const { round } = useRound();
  if (!research.researchEnabled(round)) return null;
  return (
    <Section title={t('pilot.organize.research.title', 'Research')}>
      <p className={styles.note}>
        {t('pilot.organize.research.on', 'The research part is on in this round.')}{' '}
        {t('pilot.organize.research.never', 'You can never see here who takes part in it, and nobody needs to take part to write or vote. The dataset is made with the tools that come with this app, from the public count and from what people hand to the researchers themselves.')}
      </p>
    </Section>
  );
};

export default ResearchNote;
