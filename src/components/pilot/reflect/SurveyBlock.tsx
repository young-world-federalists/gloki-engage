import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../shared';
import { Section } from '../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { research } from '../../../services/pilot';
import { useKept } from './kept';
import { surveyPath, useSurveyOffer, type Moment } from './surveyOffer';
import styles from './reflect.module.scss';

/**
 * The way to the short optional survey (docs/PILOT.md, decision 13), which has
 * a screen of its own (SurveyScreen): what stands around a question can colour
 * its answer. Nothing when there is nothing to ask this person now.
 */
const SurveyBlock: React.FC<{ moment: Moment }> = ({ moment }) => {
  const t = useT();
  const navigate = useNavigate();
  const { ref } = useRound();
  const offer = useSurveyOffer(moment);
  const answers = useKept(() => research.surveyAnswers(ref));
  const closed = useKept(() => research.surveyClosed(ref, moment));
  if (!offer) return null;
  const answered = offer.items.some((item) => answers[item.id] !== undefined);

  return (
    <Section title={moment === 'after-result'
      ? t('pilot.reflect.survey.titleResult', 'A few questions about the result (optional)')
      : t('pilot.reflect.survey.title', 'A few short questions (optional)')}
    >
      <p className={styles.text}>
        {!closed
          ? t('pilot.reflect.survey.invite', 'You said the researchers may have your survey answers. There are {n} short questions, and you can skip any of them.', { n: offer.items.length })
          : answered
            ? t('pilot.reflect.survey.thanks', 'Thank you. Your answers are kept on this device.')
            : t('pilot.reflect.survey.skipped', 'No answers saved. That is fine.')}
      </p>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={() => navigate(surveyPath(ref, moment))}>
          {closed && answered ? t('pilot.reflect.survey.see', 'See or change my answers') : t('pilot.reflect.survey.answer', 'Answer the questions')}
        </Button>
      </div>
    </Section>
  );
};

export default SurveyBlock;
