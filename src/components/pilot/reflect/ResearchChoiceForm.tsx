import React, { useId, useRef, useState } from 'react';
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

/**
 * The question, the hardest thing to know and the two choices; everything else
 * folded under its headings below. Nothing is ticked for a person who has not
 * answered.
 */
const ResearchChoiceForm: React.FC<ResearchChoiceFormProps> = ({ onSaved }) => {
  const t = useT();
  const id = useId();
  const { ref, round } = useRound();
  const content = consentText(research.consentVersionOf(round));
  const kept = useKept(() => research.getConsent(ref));
  const current = kept.decidedAt !== null && kept.version === content.version;
  const saidYes = current && (kept.ballots || kept.survey);

  const [choices, setChoices] = useState({
    ballots: current && kept.ballots,
    survey: current && kept.survey,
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

  // The error stands on the age line itself, which takes the focus.
  const ageRow = useRef<HTMLDivElement>(null);
  const missingAge = () => {
    setProblem('age');
    ageRow.current?.querySelector('input')?.focus();
  };

  return (
    <div className={clsx(styles.stack, styles.wide)}>
      <div className={styles.stack}>
        {content.status === 'draft' && (
          <p className={styles.note}>{t('pilot.reflect.choice.draft', 'Draft text, not yet approved by the researchers')}</p>
        )}
        <p className={styles.text}>{t(content.question.textKey, content.question.text)}</p>
        <p className={clsx(styles.text, styles.warning)}>{t(content.warning.textKey, content.warning.text)}</p>
        <p className={styles.note}>
          {t('pilot.reflect.choice.free', 'You can say no to both and still take full part in the round. Not even the organizer can see what you answer. Who asks, what for, and your rights stand below the choices.')}
        </p>
      </div>

      <div className={styles.stack} role="group" aria-label={t('pilot.reflect.choice.yours', 'Your choices')}>
        {content.choices.map((choice) => (
          <CheckRow
            key={choice.id}
            label={t(choice.label.textKey, choice.label.text)}
            description={t(choice.detail.textKey, choice.detail.text)}
            checked={choices[choice.id]}
            onChange={(checked) => setChoices((c) => ({ ...c, [choice.id]: checked }))}
          />
        ))}
        <div ref={ageRow}>
          <CheckRow
            label={t(content.ageLine.textKey, content.ageLine.text)}
            description={problem === 'age'
              ? <span className={styles.problem}>{t('pilot.reflect.choice.ageFirst', 'Tick this line first, then save. To say no, choose “No to both”.')}</span>
              : undefined}
            checked={age}
            onChange={(checked) => {
              setAge(checked);
              setProblem(null);
            }}
          />
        </div>
        {saidYes && (
          <p className={styles.note}>
            {t('pilot.reflect.choice.takeBack', 'If you take back a yes, what was kept for it is deleted from this device.')}
          </p>
        )}
        {problem === 'failed' && (
          <Banner tone="error">
            {t('pilot.reflect.choice.failed', 'Your choices were not saved. The research may be closed for this round, or your record is already handed over. Load the page again to see where it stands.')}
          </Banner>
        )}
        <div className={styles.actions}>
          <Button onClick={() => (age ? save(choices) : missingAge())}>
            {t('pilot.reflect.choice.save', 'Save my choices')}
          </Button>
          <Button variant="secondary" onClick={() => save({ ballots: false, survey: false })}>
            {t('pilot.reflect.choice.noToAll', 'No to both')}
          </Button>
        </div>
      </div>

      <section aria-labelledby={`${id}-more`} className={styles.stack}>
        <h3 id={`${id}-more`} className={styles.heading}>{t('pilot.reflect.choice.details', 'The details')}</h3>
        <div className={styles.folds}>
          {content.sections.map((section) => (
            <details key={section.id}>
              <summary className={styles.summary}>{t(section.heading.textKey, section.heading.text)}</summary>
              <div className={styles.fold}>
                {section.paragraphs.map((p) => <p key={p.textKey} className={styles.text}>{t(p.textKey, p.text, p.vars)}</p>)}
              </div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
};

export default ResearchChoiceForm;
