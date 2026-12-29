import React, { useEffect, useId, useRef } from 'react';
import { Plus, X } from 'lucide-react';
import { CountryMultiSelect } from '../shared';
import { useI18n } from '../../i18n';
import {
  SOURCE_LIMIT,
  TEXT_COUNTER_FROM,
  TEXT_LIMIT,
  TITLE_COUNTER_FROM,
  TITLE_LIMIT,
  type ProblemCheck,
  type ProblemFormValue,
} from '../../services/pathway/problemForm';
import { SOURCE_URL_MAX, sourceProblem } from '../../utils/sources';
import styles from './ProblemFields.module.scss';

interface ProblemFieldsProps {
  value: ProblemFormValue;
  onChange: (next: ProblemFormValue) => void;
  /**
   * The check of the last press of the form's button, or null before one. Its
   * wrong fields are named under their boxes; each new press (`attempt`)
   * moves the focus to the first of them.
   */
  check: ProblemCheck | null;
  attempt: number;
  disabled?: boolean;
}

/**
 * The problem's four fields, for the start form and the edit sheet (O3 3.4):
 * "What's the problem?" (counter from 100 of 120), "Why does this matter?"
 * (counter from 1,800 of 2,000), up to five links ("https://" is added on
 * send; a wrong one is named under its box) and the countries affected.
 */
const ProblemFields: React.FC<ProblemFieldsProps> = ({ value, onChange, check, attempt, disabled }) => {
  const { t, tn } = useI18n();
  const id = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const sourceRefs = useRef<(HTMLInputElement | null)[]>([]);

  // A press with something wrong: the first wrong field takes the focus.
  useEffect(() => {
    if (!check || attempt === 0) return;
    if (check.missing.includes('title')) titleRef.current?.focus();
    else if (check.missing.includes('text')) textRef.current?.focus();
    else if (check.badSources.length > 0) sourceRefs.current[check.badSources[0]]?.focus();
    // Only a new press moves the focus, never typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const set = (patch: Partial<ProblemFormValue>) => onChange({ ...value, ...patch });
  const sources = value.sources.length > 0 ? value.sources : [''];
  const setSource = (i: number, url: string) => set({ sources: sources.map((s, j) => (j === i ? url : s)) });
  const removeSource = (i: number) => {
    const next = sources.filter((_, j) => j !== i);
    set({ sources: next.length > 0 ? next : [''] });
  };

  const titleMissing = !!check?.missing.includes('title') && !value.title.trim();
  const textMissing = !!check?.missing.includes('text') && !value.text.trim();
  const counter = (n: number, max: number) =>
    tn('pathway.problem.counter', n, { one: '{n} of {max} characters', other: '{n} of {max} characters' }, { max });

  return (
    <div className={styles.fields}>
      <div className={styles.group}>
        <label htmlFor={`${id}-title`} className={styles.label}>
          {t('initiative.form.titleLabel', "What's the problem?")}
        </label>
        <input
          ref={titleRef}
          id={`${id}-title`}
          type="text"
          value={value.title}
          maxLength={TITLE_LIMIT}
          onChange={(e) => set({ title: e.target.value })}
          placeholder={t('initiative.form.titlePlaceholder', 'Describe the problem in one clear sentence')}
          className={styles.input}
          disabled={disabled}
          aria-invalid={titleMissing || undefined}
          aria-describedby={`${id}-title-hint${titleMissing ? ` ${id}-title-error` : ''}`}
        />
        {titleMissing && (
          <p id={`${id}-title-error`} className={styles.error}>
            {t('initiative.error.titleRequired', 'Please describe the problem')}
          </p>
        )}
        <p id={`${id}-title-hint`} className={styles.hint}>
          {t('initiative.form.titleHint', 'One clear sentence. It becomes the title.')}
          {value.title.length >= TITLE_COUNTER_FROM && <span className={styles.counter}> {counter(value.title.length, TITLE_LIMIT)}</span>}
        </p>
      </div>

      <div className={styles.group}>
        <label htmlFor={`${id}-text`} className={styles.label}>
          {t('initiative.form.descLabel', 'Why does this matter?')}
        </label>
        <textarea
          ref={textRef}
          id={`${id}-text`}
          value={value.text}
          maxLength={TEXT_LIMIT}
          onChange={(e) => set({ text: e.target.value })}
          placeholder={t('initiative.form.descPlaceholder', 'Explain the impact and why your community should care')}
          className={`${styles.input} ${styles.textarea}`}
          rows={6}
          disabled={disabled}
          aria-invalid={textMissing || undefined}
          aria-describedby={`${id}-text-hint${textMissing ? ` ${id}-text-error` : ''}`}
        />
        {textMissing && (
          <p id={`${id}-text-error`} className={styles.error}>
            {t('initiative.error.descRequired', 'Please explain why this matters')}
          </p>
        )}
        <p id={`${id}-text-hint`} className={styles.hint}>
          {t('initiative.form.descHint', 'Say who is affected and how.')}
          {value.text.length >= TEXT_COUNTER_FROM && <span className={styles.counter}> {counter(value.text.length, TEXT_LIMIT)}</span>}
        </p>
      </div>

      <fieldset className={styles.group}>
        <legend className={styles.label}>{t('pathway.problem.sourcesLabel', 'Sources (optional)')}</legend>
        <p id={`${id}-sources-hint`} className={styles.hint}>
          {t('initiative.form.evidenceHint', 'Links to articles, reports, or data that back up your case.')}
        </p>
        {sources.map((url, i) => {
          // Named from the first press on, and gone as soon as the box holds a web address.
          const bad = check ? sourceProblem(url) : null;
          return (
            <div key={i} className={styles.sourceRow}>
              <div className={styles.sourceBox}>
                <input
                  ref={(el) => { sourceRefs.current[i] = el; }}
                  type="text"
                  inputMode="url"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  value={url}
                  onChange={(e) => setSource(i, e.target.value)}
                  placeholder="https://…"
                  className={styles.input}
                  disabled={disabled}
                  aria-label={t('pathway.problem.linkN', 'Link {n}', { n: i + 1 })}
                  aria-invalid={!!bad || undefined}
                  aria-describedby={bad ? `${id}-source-${i}-error` : `${id}-sources-hint`}
                />
                {bad && (
                  <p id={`${id}-source-${i}-error`} className={styles.error}>
                    {bad === 'tooLong'
                      ? t('sources.tooLong', 'This link is too long. It can have up to {max} characters.', { max: SOURCE_URL_MAX })
                      : t('pathway.problem.badLink', 'This does not look like a web address.')}
                  </p>
                )}
              </div>
              {sources.length > 1 && (
                <button
                  type="button"
                  className={styles.removeButton}
                  onClick={() => removeSource(i)}
                  disabled={disabled}
                  aria-label={t('initiative.form.removeLink', 'Remove link')}
                >
                  <X size={16} aria-hidden />
                </button>
              )}
            </div>
          );
        })}
        {sources.length < SOURCE_LIMIT && (
          <button
            type="button"
            className={styles.addButton}
            onClick={() => set({ sources: [...sources, ''] })}
            disabled={disabled}
          >
            <Plus size={16} aria-hidden />
            {t('initiative.form.addLink', 'Add link')}
          </button>
        )}
      </fieldset>

      <div className={styles.group}>
        <p id={`${id}-countries`} className={styles.label}>
          {t('pathway.problem.countriesLabel', 'Countries affected (optional)')}
        </p>
        <p className={styles.hint}>{t('pathway.problem.countriesHint', 'Leave it empty if every country is affected.')}</p>
        <CountryMultiSelect
          value={value.countries}
          onChange={(countries) => set({ countries })}
          ariaLabel={t('pathway.problem.countriesLabel', 'Countries affected (optional)')}
          disabled={disabled}
        />
      </div>
    </div>
  );
};

export default ProblemFields;
