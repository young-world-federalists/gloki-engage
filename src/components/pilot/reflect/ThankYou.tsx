import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../shared';
import { Section } from '../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { paths, research, rules } from '../../../services/pilot';
import CreditSection from './CreditSection';
import ResearchRecordSection from './ResearchRecordSection';
import SurveyBlock from './SurveyBlock';
import SurveyScreen from './SurveyScreen';
import { focusHeading } from './focusHeading';
import { useKept } from './kept';
import { momentIn, useSurveyOffer } from './surveyOffer';
import styles from './reflect.module.scss';

/** Thanks, how to be named, then the optional survey and research record. The survey's questions have this page to themselves (`?questions=`). */
const ThankYou: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const moment = momentIn(useLocation().search);
  const { ref, round, phase, ballots } = useRound();
  const offer = useSurveyOffer(moment ?? 'after-result');
  const consent = useKept(() => research.getConsent(ref));
  const [forgotten, setForgotten] = useState(false);
  const saidYes = research.researchEnabled(round) && (consent.ballots || consent.survey);
  const done = phase === 'result';
  // All this page knows of what a person did is a ballot of theirs on this device.
  const sent = rules.knownTookPart(ballots, null);

  // Back from the questions: go on where they stood on this page.
  const researchPart = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!moment && asked.current) focusHeading(researchPart.current?.querySelector('section') ?? null);
    asked.current = !!moment;
  }, [moment]);

  if (moment && offer) return <SurveyScreen key={moment} moment={moment} version={offer.version} items={offer.items} />;

  return (
    <>
      <Section title={t('pilot.reflect.thanks.title', 'Thank you')}>
        <p className={styles.text}>
          {done && sent
            ? t('pilot.reflect.thanks.done', 'You answered this question together: “{title}” The text you chose belongs to everyone who wrote, co-signed, talked and voted, and that includes you.', { title: round.title })
            : done ? t('pilot.reflect.thanks.doneAll', 'The members answered this question together: “{title}” The text they chose belongs to everyone who wrote, co-signed, talked and voted.', { title: round.title })
              : t('pilot.reflect.thanks.going', 'You are answering this question together: “{title}” Every draft, co-signature, comment and ballot makes the answer better, so thank you for giving it your time.', { title: round.title })}
        </p>
        <div className={styles.actions}>
          <Button variant="secondary" onClick={() => navigate(paths.roundPath(ref, done ? 'result' : ''))}>
            {done ? t('pilot.reflect.thanks.result', 'See the result') : t('pilot.reflect.thanks.round', 'Go to the round')}
          </Button>
        </div>
      </Section>
      <CreditSection coAuthor={sent || phase === 'writing'} />
      <SurveyBlock moment="after-result" />
      {sent && <SurveyBlock moment="after-sending" short />}
      <div ref={researchPart} className={styles.part}>
        {saidYes && <ResearchRecordSection onForgotten={() => setForgotten(true)} />}
        {forgotten && !saidYes && (
          <Section title={t('pilot.reflect.hand.title', 'Your research record')}>
            <p className={styles.text} role="status">
              {t('pilot.reflect.hand.removed', 'The research data is removed from this device.')}
            </p>
          </Section>
        )}
      </div>
    </>
  );
};

export default ThankYou;
