import React, { useRef, useState } from 'react';
import clsx from 'clsx';
import { Banner, Button } from '../../shared';
import { ScaleRow, Section } from '../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { SURVEY_VERSION, research, surveyItems, type SurveyAnswers, type SurveyItem } from '../../../services/pilot';
import RadioRows from './RadioRows';
import { keptChanged, useKept } from './kept';
import styles from './reflect.module.scss';

interface SurveyBlockProps {
  moment: SurveyItem['moment'];
  /** After saving, and after "Skip". */
  onDone?: () => void;
}

/**
 * The short optional survey (docs/PILOT.md, decision 13). Nothing unless
 * research is on, the person agreed to share survey answers, and, for the
 * questions about the result, there is a result.
 */
const SurveyBlock: React.FC<SurveyBlockProps> = ({ moment, onDone }) => {
  const { ref, round, phase } = useRound();
  const consent = useKept(() => research.getConsent(ref));
  const handedOver = useKept(() => research.handedOver(ref) !== null);

  if (!research.researchEnabled(round) || !consent.survey || handedOver) return null;
  if (consent.version !== research.consentVersionOf(round)) return null;
  if (moment === 'after-result' && phase !== 'result') return null;
  const version = round.settings.research.surveyVersion || SURVEY_VERSION;
  const items = surveyItems(version, moment);
  if (items.length === 0) return null;
  return <Questions key={`${version}/${moment}`} items={items} draft={research.surveyIsDraft(version)} onDone={onDone} />;
};

const Questions: React.FC<{ items: SurveyItem[]; draft: boolean; onDone?: () => void }> = ({ items, draft, onDone }) => {
  const t = useT();
  const { ref } = useRound();
  const kept = useKept(() => research.surveyAnswers(ref));
  const given = items.filter((item) => kept[item.id] !== undefined).length;
  // An empty string is an answer taken back, which is also how the service clears one.
  const [answers, setAnswers] = useState<SurveyAnswers>(kept);
  const [view, setView] = useState<'questions' | 'saved' | 'skipped'>(given > 0 ? 'saved' : 'questions');
  const [problem, setProblem] = useState<'nothing' | 'failed' | null>(null);
  const block = useRef<HTMLDivElement>(null);

  const answer = (item: SurveyItem, value: number | string) => {
    setAnswers((a) => ({ ...a, [item.id]: value }));
    setProblem(null);
  };

  const finish = (next: 'saved' | 'skipped') => {
    setProblem(null);
    setView(next);
    block.current?.focus();
    onDone?.();
  };

  const save = () => {
    const mine = Object.fromEntries(items.filter((item) => answers[item.id] !== undefined).map((item) => [item.id, answers[item.id]]));
    const some = Object.values(mine).some((value) => value !== '');
    if (!some && given === 0) {
      setProblem('nothing');
      return;
    }
    if (!research.saveSurveyAnswers(ref, mine)) {
      setProblem('failed');
      return;
    }
    keptChanged();
    finish(some ? 'saved' : 'skipped');
  };

  const question = (item: SurveyItem) => {
    const value = answers[item.id] ?? '';
    const words = t(item.textKey, item.text);
    const chosen = item.type === 'scale5' ? research.SCALE5.find((point) => point.value === value) : undefined;
    return (
      <div key={item.id}>
        {item.type === 'scale5' ? (
          <ScaleRow statement={words} value={typeof value === 'number' ? value : null} onChange={(n) => answer(item, n)} />
        ) : (
          <RadioRows
            legend={words}
            options={(item.options ?? []).map((o) => ({ value: o.value, label: t(o.textKey, o.text) }))}
            value={value === '' ? null : String(value)}
            onChange={(v) => answer(item, v)}
          />
        )}
        {value !== '' && (
          <div className={styles.answer}>
            <p className={styles.note}>{chosen && t('pilot.reflect.survey.chosen', 'Your answer: {answer}', { answer: t(chosen.textKey, chosen.text) })}</p>
            <Button variant="ghost" onClick={() => answer(item, '')} aria-label={t('pilot.reflect.survey.clearOne', 'Clear: {question}', { question: words })}>
              {t('pilot.reflect.survey.clear', 'Clear')}
            </Button>
          </div>
        )}
      </div>
    );
  };

  const groups = [
    { id: 'approval', title: t('pilot.reflect.survey.aboutApproval', 'About the approval ballot'), items: items.filter((i) => i.about === 'approval') },
    { id: 'quadratic', title: t('pilot.reflect.survey.aboutQuadratic', 'About the quadratic ballot'), items: items.filter((i) => i.about === 'quadratic') },
    { id: 'all', title: t('pilot.reflect.survey.aboutAll', 'All in all'), items: items.filter((i) => !i.about) },
  ].filter((group) => group.items.length > 0);

  return (
    <Section title={t('pilot.reflect.survey.title', 'A few short questions (optional)')}>
      <div ref={block} tabIndex={-1} className={clsx(styles.stack, view === 'questions' && styles.wide)}>
        {view === 'questions' ? (
          <>
            <div className={styles.stack}>
              <p className={styles.text}>
                {t('pilot.reflect.survey.intro', 'Answer the ones you like. Your answers stay on this device until you hand over your research record yourself.')}
              </p>
              {draft && <p className={styles.note}>{t('pilot.reflect.survey.draft', 'Draft questions')}</p>}
            </div>
            {groups.length === 1 ? groups[0].items.map(question) : groups.map((group) => (
              <Section key={group.id} level={3} title={group.title}>
                <div className={clsx(styles.stack, styles.wide)}>{group.items.map(question)}</div>
              </Section>
            ))}
            {problem === 'nothing' && (
              <Banner>{t('pilot.reflect.survey.nothing', 'You have not answered anything yet. Choose an answer, or skip the questions.')}</Banner>
            )}
            {problem === 'failed' && (
              <Banner tone="error">
                {t('pilot.reflect.survey.failed', 'Your answers were not saved. The research may be closed for this round, or your record is already handed over. Load the page again to see where it stands.')}
              </Banner>
            )}
            <div className={styles.actions}>
              <Button onClick={save}>{t('pilot.reflect.survey.save', 'Save answers')}</Button>
              <Button variant="ghost" onClick={() => { setAnswers(kept); finish(given > 0 ? 'saved' : 'skipped'); }}>
                {t('pilot.reflect.survey.skip', 'Skip')}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className={styles.text} role="status">
              {view === 'saved'
                ? t('pilot.reflect.survey.thanks', 'Thank you. Your answers are kept on this device.')
                : t('pilot.reflect.survey.skipped', 'No answers saved. That is fine.')}
            </p>
            <div className={styles.actions}>
              <Button variant="secondary" onClick={() => setView('questions')}>
                {view === 'saved' ? t('pilot.reflect.survey.see', 'See or change my answers') : t('pilot.reflect.survey.answer', 'Answer the questions')}
              </Button>
            </div>
          </>
        )}
      </div>
    </Section>
  );
};

export default SurveyBlock;
