import React, { useId, useRef, useState } from 'react';
import { Button, ContextCard, Modal, SourcesInput } from '../shared';
import DiscardDraftDialog from '../shared/DiscardDraftDialog';
import { useI18n } from '../../i18n';
import { errorText, reportError } from '../../services/errorText';
import { normalizeSources, type SourceLink } from '../../utils/sources';
import { TOP_CAUSES_ALIGN, type CauseRank } from '../../utils/causes';
import type { Draft } from '../../hooks/useDraft';
import styles from './AddSolutionForm.module.scss';

/**
 * What the form holds while someone writes. The board keeps it with
 * `useDraft(issueId, 'solution', empty)` and hands it in, so that its button can
 * say "Continue your solution".
 */
export interface SolutionDraft {
  /** The cause it answers: a cause's id, or '' while none is chosen. */
  causeId: string;
  text: string;
  /** "Who needs to do what?": three boxes, at least one filled in. */
  steps: string[];
  /** "How will we know it worked?": two boxes, optional. */
  signs: string[];
  sources: SourceLink[];
}


/** A solution ready to add (`add_proposal`'s values). */
export interface NewSolution {
  text: string;
  commitments: string[];
  metrics: string[];
  sources: SourceLink[];
  /** '' when the issue has no causes. */
  causeId: string;
}

interface AddSolutionFormProps {
  isOpen: boolean;
  /** Closes the sheet. What was written stays (Cancel, X and Escape all keep it). */
  onClose: () => void;
  /** The board's draft of this form (`useDraft`), so the board can say "Continue your solution". */
  draft: Draft<SolutionDraft>;
  /** Every cause of the issue, ranked: the first five are the main causes. */
  causes: CauseRank[];
  /** The step has closed (the vote started): nothing can be added, the text stays to copy. */
  closed: boolean;
  /** Adds the solution. Rejects with the write's error; the form then stays open with the text. */
  onSubmit: (solution: NewSolution) => Promise<void>;
  /** The problem, at the top of the sheet. */
  problem?: { title: string; text: string } | null;
}

const TEXT_MAX = 500;
const TEXT_COUNT_FROM = 400;
const LINE_MAX = 280;
const STEPS = 3;
const SIGNS = 2;

const padded = (rows: readonly string[] | undefined, n: number): string[] =>
  Array.from({ length: n }, (_, i) => (rows && typeof rows[i] === 'string' ? rows[i] : ''));

/** A link typed without its scheme ("example.org/report") gets "https://". */
const withScheme = (url: string): string => {
  const trimmed = url.trim();
  if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
};

type Field = 'cause' | 'text' | 'steps';

/**
 * "Add a solution": a full-height sheet on phones (Modal `fullScreen`), the
 * fields of O3 3.6 in order. Nothing is preselected; the button is always there,
 * and pressing it with something missing names what is missing in one line and
 * puts the focus on the first such field. What is typed is kept in the tab
 * (useDraft) through Cancel, X, Escape and a reload; a tap on the backdrop does
 * nothing. Only "Discard" (after asking) and a successful add forget it.
 */
const AddSolutionForm: React.FC<AddSolutionFormProps> = ({ isOpen, onClose, draft, causes, closed, onSubmit, problem }) => {
  const { t, locale } = useI18n();
  const uid = useId();
  const [missing, setMissing] = useState<Field[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [refusedClosed, setRefusedClosed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const firstCause = useRef<HTMLInputElement>(null);
  const changeCause = useRef<HTMLButtonElement>(null);
  // The chosen cause shows as a card right above "Your solution"; "Change" opens the list again.
  const [choosing, setChoosing] = useState(false);
  const tapped = useRef(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const firstStep = useRef<HTMLInputElement>(null);

  const value = draft.value;
  const steps = padded(value.steps, STEPS);
  const signs = padded(value.signs, SIGNS);
  const sources = Array.isArray(value.sources) && value.sources.length > 0 ? value.sources : [{ url: '' }];
  const main = causes.slice(0, TOP_CAUSES_ALIGN);
  const other = causes.slice(TOP_CAUSES_ALIGN);
  const hasCauses = causes.length > 0;
  // A kept draft may name a cause its writer has since deleted: then none is chosen.
  const causeId = hasCauses && causes.some((c) => c.comment.id === value.causeId) ? value.causeId : '';
  const chosen = causeId ? causes.find((c) => c.comment.id === causeId) ?? null : null;
  const showList = hasCauses && (!chosen || choosing);

  const set = (patch: Partial<SolutionDraft>) => {
    draft.setValue((was) => ({ ...was, ...patch }));
    setFailure(null);
  };

  const close = () => {
    setMissing([]);
    setFailure(null);
    setChoosing(false);
    onClose();
  };

  const isClosed = closed || refusedClosed;

  const handleSubmit = async () => {
    if (submitting || isClosed) return;
    const gaps: Field[] = [];
    if (hasCauses && !causeId) gaps.push('cause');
    if (!value.text.trim()) gaps.push('text');
    if (!steps.some((s) => s.trim())) gaps.push('steps');
    setMissing(gaps);
    setFailure(null);
    if (gaps.length > 0) {
      const target = gaps[0] === 'cause' ? firstCause.current : gaps[0] === 'text' ? textRef.current : firstStep.current;
      target?.focus();
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        text: value.text.trim(),
        commitments: steps.map((s) => s.trim()).filter(Boolean),
        metrics: signs.map((s) => s.trim()).filter(Boolean),
        sources: normalizeSources(sources.map((s) => ({ ...s, url: withScheme(s.url) }))),
        causeId: hasCauses ? causeId : '',
      });
      draft.clear();
      close();
    } catch (err) {
      reportError('AddSolutionForm', err);
      // The contract's own refusal once the vote has started (`solutionsOpen`).
      if (/solutions are closed/i.test(err instanceof Error ? err.message : String(err))) setRefusedClosed(true);
      else setFailure(t('mechanisms.approval.failed', 'We could not confirm that this was saved. {detail}', { detail: errorText(err, t) }));
    } finally {
      setSubmitting(false);
    }
  };

  const fieldName: Record<Field, string> = {
    cause: t('pathway.solutions.missingCause', 'the cause it answers'),
    text: t('pathway.solutions.missingText', 'your solution'),
    steps: t('pathway.solutions.missingSteps', 'at least one step'),
  };
  const listed = missing.map((f) => fieldName[f]);
  const missingLine = listed.length > 0
    ? t('pathway.solutions.missing', 'Still needed: {fields}.', {
        fields: typeof Intl.ListFormat === 'function'
          ? new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(listed)
          : listed.join(', '),
      })
    : null;
  const missingId = `${uid}-missing`;
  const invalid = (f: Field) => (missing.includes(f) ? { 'aria-invalid': true as const, 'aria-describedby': missingId } : {});

  const causeRadio = (c: CauseRank, i: number, first: boolean) => (
    <label key={c.comment.id} className={styles.option} onPointerDown={() => { tapped.current = true; }}>
      <input
        ref={first && i === 0 ? firstCause : undefined}
        type="radio"
        name={`${uid}-cause`}
        value={c.comment.id}
        checked={causeId === c.comment.id}
        onChange={() => {
          set({ causeId: c.comment.id });
          setMissing((was) => was.filter((f) => f !== 'cause'));
          // A tap folds the list into the chosen cause, its "Choose another cause" taking the focus.
          // Arrow keys move through the list without folding it.
          if (tapped.current) {
            tapped.current = false;
            setChoosing(false);
            setTimeout(() => changeCause.current?.focus(), 0);
          }
        }}
        onClick={() => {
          // A tap on the cause that was already chosen folds the list too.
          if (tapped.current && causeId === c.comment.id) {
            tapped.current = false;
            setChoosing(false);
          }
        }}
        {...(first && i === 0 ? invalid('cause') : {})}
      />
      <span className={styles.optionText}>{c.comment.text}</span>
    </label>
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={close}
        fullScreen
        closeOnBackdrop={false}
        size="lg"
        title={t('pathway.solutions.formTitle', 'Add a solution')}
        closeLabel={t('common.close', 'Close')}
      >
        <div className={styles.form}>
          {problem && (
            <ContextCard title={problem.title} body={problem.text} titleAs="p" lines={3}
              ariaLabel={t('pathway.causes.aboutProblem', 'The problem')} />
          )}
          {showList && (
            <fieldset className={styles.group}>
              <legend className={styles.label}>{t('pathway.solutions.causeLabel', 'Which cause does it answer?')}</legend>
              {main.length > 0 && (
                <div className={styles.causeGroup} role="group" aria-labelledby={`${uid}-main`}>
                  <p id={`${uid}-main`} className={styles.groupName}>{t('pathway.solutions.mainCauses', 'Main causes')}</p>
                  {main.map((c, i) => causeRadio(c, i, true))}
                </div>
              )}
              {other.length > 0 && (
                <div className={styles.causeGroup} role="group" aria-labelledby={`${uid}-other`}>
                  <p id={`${uid}-other`} className={styles.groupName}>{t('pathway.solutions.otherCauses', 'Other causes')}</p>
                  {other.map((c, i) => causeRadio(c, i, false))}
                </div>
              )}
            </fieldset>
          )}

          <div className={styles.group}>
            {/* The chosen cause right above the text, so a phone's keyboard leaves it in sight. */}
            {chosen && !choosing && (
              <>
                <div className={styles.chosenHead}>
                  <p className={styles.label}>{t('pathway.solutions.chosenCause', 'The cause it answers')}</p>
                  <button ref={changeCause} type="button" className={styles.change} onClick={() => setChoosing(true)}>
                    {t('pathway.solutions.changeCause', 'Change')}
                  </button>
                </div>
                <ContextCard body={chosen.comment.text} lines={4}
                  ariaLabel={t('pathway.solutions.chosenCause', 'The cause it answers')} className={styles.chosen} />
              </>
            )}
            <label className={styles.label} htmlFor={`${uid}-text`}>{t('pathway.solutions.textLabel', 'Your solution')}</label>
            <textarea
              ref={textRef}
              id={`${uid}-text`}
              className={styles.textarea}
              value={value.text}
              maxLength={TEXT_MAX}
              rows={4}
              onChange={(e) => {
                set({ text: e.target.value });
                if (e.target.value.trim()) setMissing((was) => was.filter((f) => f !== 'text'));
              }}
              {...invalid('text')}
            />
            {value.text.length >= TEXT_COUNT_FROM && (
              <p className={styles.counter}>
                {t('pathway.solutions.textCount', '{n} of {max} characters', { n: value.text.length, max: TEXT_MAX })}
              </p>
            )}
          </div>

          <fieldset className={styles.group}>
            <legend className={styles.label}>{t('pathway.solutions.stepsLabel', 'Who needs to do what? One step per box.')}</legend>
            {steps.map((s, i) => (
              <div key={i} className={styles.line}>
                <label className={styles.lineLabel} htmlFor={`${uid}-step-${i}`}>
                  {t('pathway.solutions.stepN', 'Step {n}', { n: i + 1 })}
                </label>
                <input
                  ref={i === 0 ? firstStep : undefined}
                  id={`${uid}-step-${i}`}
                  className={styles.input}
                  type="text"
                  value={s}
                  maxLength={LINE_MAX}
                  onChange={(e) => {
                    set({ steps: steps.map((v, j) => (j === i ? e.target.value : v)) });
                    if (e.target.value.trim()) setMissing((was) => was.filter((f) => f !== 'steps'));
                  }}
                  {...(i === 0 ? invalid('steps') : {})}
                />
              </div>
            ))}
          </fieldset>

          <fieldset className={styles.group} aria-describedby={`${uid}-signs-hint`}>
            <legend className={styles.label}>{t('pathway.solutions.signsLabel', 'How will we know it worked? (optional)')}</legend>
            <p id={`${uid}-signs-hint`} className={styles.hint}>
              {t('pathway.solutions.signsHint', 'Something people can see or count, for example: fewer lorries idling at 8 am.')}
            </p>
            {signs.map((s, i) => (
              <input
                key={i}
                className={styles.input}
                type="text"
                value={s}
                maxLength={LINE_MAX}
                aria-label={t('pathway.solutions.signN', 'Sign {n}', { n: i + 1 })}
                onChange={(e) => set({ signs: signs.map((v, j) => (j === i ? e.target.value : v)) })}
              />
            ))}
          </fieldset>

          <div className={styles.group}>
            <p className={styles.label}>{t('pathway.solutions.sourcesLabel', 'Sources (optional)')}</p>
            <SourcesInput value={sources} onChange={(next) => set({ sources: next })} />
          </div>

          <p className={styles.note}>
            {t('pathway.solutions.final', 'Once added, a solution cannot be changed or deleted. If it wins, your name is printed on the mandate.')}
          </p>
          <p className={styles.note}>
            {t('mechanisms.approval.recorded', 'Recorded under your account. Anyone who can read this issue can look it up.')}
          </p>
          {isClosed && (
            <p className={styles.warning}>
              {t('pathway.solutions.closedKept', 'Solutions closed when the vote started. Your text is kept on this page: copy it if you want it.')}
            </p>
          )}
          {missingLine && <p id={missingId} className={styles.warning}>{missingLine}</p>}
          {failure && <p role="alert" className={styles.error}>{failure}</p>}
          <div className={styles.actions}>
            {draft.hasText && (
              <Button variant="secondary" onClick={() => draft.requestClose(close)}>
                {t('pathway.live.discard', 'Discard')}
              </Button>
            )}
            <Button variant="primary" onClick={handleSubmit} loading={submitting} disabled={isClosed}>
              {t('pathway.solutions.post', 'Post solution')}
            </Button>
          </div>
        </div>
      </Modal>
      <DiscardDraftDialog {...draft.discardDialog} />
    </>
  );
};

export default AddSolutionForm;
