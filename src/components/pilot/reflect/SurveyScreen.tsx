import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Banner, Button } from '../../shared';
import { LoadState, Section, useLoad } from '../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listDrafts, paths, research, type SurveyAnswers, type SurveyItem } from '../../../services/pilot';
import RadioRows from './RadioRows';
import ScaleQuestion from './ScaleQuestion';
import { focusHeading } from './focusHeading';
import { keptChanged, useKept } from './kept';
import type { Moment } from './surveyOffer';
import styles from './reflect.module.scss';

interface SurveyScreenProps {
  moment: Moment;
  version: string;
  items: SurveyItem[];
}

/** One part of the survey, alone on its screen. */
const SurveyScreen: React.FC<SurveyScreenProps> = ({ moment, version, items }) => {
  const t = useT();
  const navigate = useNavigate();
  const { ref, ballots } = useRound();
  const kept = useKept(() => research.surveyAnswers(ref));
  const given = items.filter((item) => kept[item.id] !== undefined).length;
  // An empty string is an answer taken back, which is also how the service clears one.
  const [answers, setAnswers] = useState<SurveyAnswers>(kept);
  const [view, setView] = useState<'questions' | 'saved' | 'skipped'>('questions');
  const [problem, setProblem] = useState<'nothing' | 'failed' | null>(null);
  const block = useRef<HTMLDivElement>(null);
  const drafts = useLoad(async () => (items.some((item) => item.type === 'draft') ? listDrafts(ref) : []), [ref, items]);

  // The page changed under the person: say where they are.
  useEffect(() => focusHeading(block.current), []);

  const answer = (item: SurveyItem, value: number | string) => {
    setAnswers((a) => ({ ...a, [item.id]: value }));
    setProblem(null);
  };

  const finish = (next: 'saved' | 'skipped') => {
    if (!research.closeSurvey(ref, moment)) {
      setProblem('failed');
      return;
    }
    keptChanged();
    setProblem(null);
    setView(next);
    focusHeading(block.current);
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
    finish(some ? 'saved' : 'skipped');
  };

  const optionsOf = (item: SurveyItem) => {
    const said = (item.options ?? []).map((o) => ({ value: o.value, label: t(o.textKey, o.text) }));
    if (item.type !== 'draft') return said;
    const onBallot = (ballots?.approval ?? ballots?.quadratic)?.draftIds ?? [];
    return [
      ...onBallot.map((id) => ({
        value: String(id),
        label: drafts.data?.find((d) => d.id === id)?.title || t('pilot.reflect.survey.draftNumber', 'Draft {n}', { n: id }),
      })),
      ...said,
    ];
  };

  const question = (item: SurveyItem) => {
    const value = answers[item.id] ?? '';
    const words = t(item.textKey, item.text);
    const point = item.type === 'scale' && typeof value === 'number' ? research.SCALES[item.scale!][value - 1] : undefined;
    const options = item.type === 'scale' ? [] : optionsOf(item);
    // Without the ballot's drafts there is nothing to pick from.
    if (item.type === 'draft' && options.length === item.options?.length) return null;
    const rows = (
      <RadioRows
        legend={words}
        options={options}
        value={value === '' ? null : String(value)}
        onChange={(v) => answer(item, item.type === 'draft' && /^\d+$/.test(v) ? Number(v) : v)}
      />
    );
    return (
      <div key={item.id}>
        {item.type === 'scale'
          ? <ScaleQuestion legend={words} scale={item.scale!} value={typeof value === 'number' ? value : null} onChange={(n) => answer(item, n)} />
          : item.type === 'draft' ? <LoadState state={drafts}>{rows}</LoadState> : rows}
        {value !== '' && (
          <div className={styles.answer}>
            <p className={styles.note}>{point && t('pilot.reflect.survey.chosen', 'Your answer: {answer}', { answer: t(point.textKey, point.text) })}</p>
            <Button
              variant="ghost"
              onClick={(e) => {
                // The button goes away with the answer: the question keeps the focus.
                e.currentTarget.parentElement?.parentElement?.querySelector<HTMLElement>('[data-question]')?.focus();
                answer(item, '');
              }}
              aria-label={t('pilot.reflect.survey.clearOne', 'Clear: {question}', { question: words })}
            >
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
    <Section title={moment === 'after-result'
      ? t('pilot.reflect.survey.titleResult', 'A few questions about the result (optional)')
      : t('pilot.reflect.survey.title', 'A few short questions (optional)')}
    >
      <div ref={block} className={clsx(styles.stack, view === 'questions' && styles.wide)}>
        {view === 'questions' ? (
          <>
            <div className={styles.stack}>
              <p className={styles.text}>
                {t('pilot.reflect.survey.intro', 'Answer the ones you like. Your answers stay on this device until you hand over your research record yourself.')}
              </p>
              {research.surveyIsDraft(version) && <p className={styles.note}>{t('pilot.reflect.survey.draft', 'Draft questions')}</p>}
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
            {moment === 'after-sending' && (
              <p className={styles.text}>
                {t('pilot.reflect.survey.comeBack', 'When the result is in, open this page again on this device. There are a few more questions then, and you can hand your record to the researchers.')}
              </p>
            )}
            <div className={styles.actions}>
              {moment === 'after-result' ? (
                <Button onClick={() => navigate(paths.roundPath(ref, 'thanks'))}>{t('pilot.reflect.survey.toRecord', 'Go on to your research record')}</Button>
              ) : (
                <Button onClick={() => navigate(paths.roundPath(ref))}>{t('pilot.reflect.thanks.round', 'Go to the round')}</Button>
              )}
              <Button variant="ghost" onClick={() => { setView('questions'); focusHeading(block.current); }}>
                {view === 'saved' ? t('pilot.reflect.survey.see', 'See or change my answers') : t('pilot.reflect.survey.answer', 'Answer the questions')}
              </Button>
            </div>
          </>
        )}
      </div>
    </Section>
  );
};

export default SurveyScreen;
