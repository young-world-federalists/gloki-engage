import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../shared';
import { Section } from '../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { paths, research } from '../../../services/pilot';
import CreditSection from './CreditSection';
import ResearchRecordSection from './ResearchRecordSection';
import SurveyBlock from './SurveyBlock';
import { useKept } from './kept';
import styles from './reflect.module.scss';

/** Thanks, how to be named, then the optional survey and research record. */
const ThankYou: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const { ref, round, phase } = useRound();
  const consent = useKept(() => research.getConsent(ref));
  const [forgotten, setForgotten] = useState(false);
  const saidYes = research.researchEnabled(round) && (consent.ballots || consent.survey || consent.interview);
  const done = phase === 'result';

  return (
    <>
      <Section title={t('pilot.reflect.thanks.title', 'Thank you')}>
        <p className={styles.text}>
          {done
            ? t('pilot.reflect.thanks.done', 'You answered this question together: “{title}” The text you chose belongs to everyone who wrote, co-signed, talked and voted, and that includes you.', { title: round.title })
            : t('pilot.reflect.thanks.going', 'You are answering this question together: “{title}” Every draft, co-signature, comment and ballot makes the answer better, so thank you for giving it your time.', { title: round.title })}
        </p>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => navigate(paths.roundPath(ref, done ? 'result' : ''))}>
            {done ? t('pilot.reflect.thanks.result', 'See the result') : t('pilot.reflect.thanks.round', 'Go to the round')}
          </Button>
        </div>
      </Section>
      <CreditSection />
      <SurveyBlock moment="after-result" />
      {saidYes && <ResearchRecordSection onForgotten={() => setForgotten(true)} />}
      {forgotten && !saidYes && (
        <Section title={t('pilot.reflect.hand.title', 'Your research record')}>
          <p className={styles.text} role="status">
            {t('pilot.reflect.hand.removed', 'The research data is removed from this device.')}
          </p>
        </Section>
      )}
    </>
  );
};

export default ThankYou;
