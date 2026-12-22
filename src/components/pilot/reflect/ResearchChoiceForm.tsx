import React, { useId, useState } from 'react';
import clsx from 'clsx';
import { Banner, Button } from '../../shared';
import { CheckRow } from '../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { consentText, research } from '../../../services/pilot';
import { keptChanged, useKept } from './kept';
import styles from './reflect.module.scss';

interface ResearchChoiceFormProps {
  /** The choices are saved. */
  onSaved: () => void;
}

/** What the research is, and the three choices. Nothing is ticked for a person who has not answered. */
const ResearchChoiceForm: React.FC<ResearchChoiceFormProps> = ({ onSaved }) => {
  const t = useT();
  const id = useId();
  const { ref, round } = useRound();
  const content = consentText(research.consentVersionOf(round));
  const kept = useKept(() => research.getConsent(ref));
  const current = kept.decidedAt !== null && kept.version === content.version;
  const saidYes = current && (kept.ballots || kept.survey || kept.interview);

  const [choices, setChoices] = useState({
    ballots: current && kept.ballots,
    survey: current && kept.survey,
    interview: current && kept.interview,
  });
  // A yes to this very text was only saved with the age line ticked.
  const [age, setAge] = useState(saidYes);
  const [problem, setProblem] = useState<'age' | 'failed' | null>(null);

  const save = (next: typeof choices) => {
    if (!research.setConsent(ref, { version: content.version, ...next, decidedAt: null })) {
      setProblem('failed');
      return;
    }
    keptChanged();
    onSaved();
  };

  const information = content.sections.map((section) => (
    <section key={section.id} aria-labelledby={`${id}-${section.id}`} className={styles.stack}>
      <h3 id={`${id}-${section.id}`} className={styles.heading}>{t(section.heading.textKey, section.heading.text)}</h3>
      {section.paragraphs.map((p) => <p key={p.textKey} className={styles.text}>{t(p.textKey, p.text, p.vars)}</p>)}
    </section>
  ));

  return (
    <div className={clsx(styles.stack, styles.wide)}>
      {content.status === 'draft' && (
        <p className={styles.note}>{t('pilot.reflect.choice.draft', 'Draft text, not yet approved by the researchers')}</p>
      )}
      {current ? (
        <details>
          <summary className={styles.summary}>{t('pilot.reflect.choice.readAgain', 'Read the information again')}</summary>
          <div className={clsx(styles.stack, styles.wide)}>{information}</div>
        </details>
      ) : information}

      <section aria-labelledby={`${id}-yours`} className={styles.stack}>
        <h3 id={`${id}-yours`} className={styles.heading}>{t('pilot.reflect.choice.yours', 'Your choices')}</h3>
        <p className={styles.note}>
          {t('pilot.reflect.choice.free', 'You can say no to everything and still take full part in the round. Not even the organizer can see what you answer.')}
        </p>
        {content.choices.map((choice) => (
          <CheckRow
            key={choice.id}
            label={t(choice.label.textKey, choice.label.text)}
            description={t(choice.detail.textKey, choice.detail.text)}
            checked={choices[choice.id]}
            onChange={(checked) => setChoices((c) => ({ ...c, [choice.id]: checked }))}
          />
        ))}
        <CheckRow
          label={t(content.ageLine.textKey, content.ageLine.text)}
          checked={age}
          onChange={(checked) => {
            setAge(checked);
            setProblem(null);
          }}
        />
        {saidYes && (
          <p className={styles.note}>
            {t('pilot.reflect.choice.takeBack', 'If you take back a yes, what was kept for it is deleted from this device.')}
          </p>
        )}
        {problem === 'age' && (
          <Banner tone="error">
            {t('pilot.reflect.choice.ageFirst', 'Tick the line about your age first, then save. To say no, choose “No to everything”.')}
          </Banner>
        )}
        {problem === 'failed' && (
          <Banner tone="error">
            {t('pilot.reflect.choice.failed', 'Your choices were not saved. The research may be closed for this round, or your record is already handed over. Load the page again to see where it stands.')}
          </Banner>
        )}
        <div className={styles.actions}>
          <Button onClick={() => (age ? save(choices) : setProblem('age'))}>
            {t('pilot.reflect.choice.save', 'Save my choices')}
          </Button>
          <Button variant="secondary" onClick={() => save({ ballots: false, survey: false, interview: false })}>
            {t('pilot.reflect.choice.noToAll', 'No to everything')}
          </Button>
        </div>
      </section>
    </div>
  );
};

export default ResearchChoiceForm;
