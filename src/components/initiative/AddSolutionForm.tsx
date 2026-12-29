import React, { useEffect, useId, useRef, useState } from 'react';
import { Button, ContextCard, Modal, SourcesInput } from '../shared';
import DiscardDraftDialog from '../shared/DiscardDraftDialog';
import { useI18n } from '../../i18n';
import { reportError } from '../../services/errorText';
import { failureText } from '../../services/lostAnswer';
import { checkSources, type SourceLink } from '../../utils/sources';
import { TOP_CAUSES_ALIGN, type CauseRank } from '../../utils/causes';
import {
  COUNT_MAX, NOW_MAX, OTHER_CHOICE, OTHER_REASON_MAX, shortSolutionFields, shortSolutionGaps, signMetrics, type ShortGap,
} from '../../services/pathway/solutionFields';
import type { Draft } from '../../hooks/useDraft';
import styles from './AddSolutionForm.module.scss';

/**
 * What the form holds while someone writes. The board keeps it with
 * `useDraft(issueId, 'solution', empty)` and hands it in, so that its button can
 * say "Continue your solution".
 */
export interface SolutionDraft {
  /** The cause it answers: a cause's id, `OTHER_CHOICE` for "Something else" (short issues), or '' while none is chosen. */
  causeId: string;
  text: string;
  /** "Who needs to do what?": three boxes, at least one filled in. */
  steps: string[];
  /** "How will we know it worked?": two boxes, optional. */
  signs: string[];
  sources: SourceLink[];
  // The short form's own boxes. A draft kept from before they existed lacks them.
  /** What it answers when it answers no named cause. */
  otherReason?: string;
  /** "What will we count to know it worked?" */
  count?: string;
  /** "Where is it now?" */
  now?: string;
}

/** A solution ready to add (`add_proposal`'s values). */
export interface NewSolution {
  text: string;
  commitments: string[];
  metrics: string[];
  sources: SourceLink[];
  /** '' when the issue has no causes; on a short issue it may carry a reason instead (services/pathway/solutionFields.ts). */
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
  /** The issue follows the short pathway (docs/SHORT_PATHWAY.md): the count and where it is now are asked. Default false. */
  short?: boolean;
  /** Short issues: the causes could not be read, and the writer goes on by saying what it answers. */
  causesUnread?: boolean;
  /**
   * Adds the solution. The form stays open with the text when it rejects with the error of a write that did not
   * happen, and when it gives a sentence: the answer was lost, and the solution is not there or nobody knows.
   */
  onSubmit: (solution: NewSolution) => Promise<string | null>;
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

type Field = ShortGap;

/**
 * "Add a solution": a full-height sheet on phones (Modal `fullScreen`), the
 * fields of O3 3.6 in order. Nothing is preselected; the button is always there,
 * and pressing it with something missing says so at each such field, lists them
 * in one line by the button, and brings the first into view with the focus on it. What is typed is kept in the tab
 * (useDraft) through Cancel, X, Escape and a reload; a tap on the backdrop does
 * nothing. Only "Discard" (after asking) and a successful add forget it.
 *
 * `short` is the same sheet for a short-pathway issue: it offers "Something else" with a reason, and asks what will be
 * counted and where that is now. Without it nothing here differs from before.
 */
const AddSolutionForm: React.FC<AddSolutionFormProps> = ({ isOpen, onClose, draft, causes, closed, short = false, causesUnread = false, onSubmit, problem }) => {
  const { t, locale } = useI18n();
  const uid = useId();
  const [missing, setMissing] = useState<Field[]>([]);
  // The first missing field of the last press of the button (`press`: the same one can come twice).
  const [goTo, setGoTo] = useState<{ field: Field; press: number } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [refusedClosed, setRefusedClosed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Presses of the button with a wrong source: `SourcesInput` says so at the row.
  const [sourceTry, setSourceTry] = useState(0);
  const firstCause = useRef<HTMLInputElement>(null);
  const changeCause = useRef<HTMLButtonElement>(null);
  // The chosen cause shows as a card right above "Your solution"; "Change" opens the list again.
  // A short issue asks the cause after the solution, so its list stays open below it.
  const [choosing, setChoosing] = useState(false);
  const tapped = useRef(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const firstStep = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLInputElement>(null);
  const countRef = useRef<HTMLInputElement>(null);
  const nowRef = useRef<HTMLInputElement>(null);

  // Once its message is on the page: the field in sight with what is missing, and the focus in it.
  useEffect(() => {
    if (!goTo) return;
    const boxes = { cause: firstCause, text: textRef, steps: firstStep, reason: reasonRef, count: countRef, now: nowRef };
    const box = boxes[goTo.field].current;
    const said = document.getElementById(`${uid}-need-${goTo.field}`);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    box?.focus({ preventScroll: true });
    (said ?? box)?.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }, [goTo, uid]);

  const value = draft.value;
  const steps = padded(value.steps, STEPS);
  const signs = padded(value.signs, SIGNS);
  const sources = Array.isArray(value.sources) && value.sources.length > 0 ? value.sources : [{ url: '' }];
  const main = causes.slice(0, TOP_CAUSES_ALIGN);
  const other = causes.slice(TOP_CAUSES_ALIGN);
  const hasCauses = causes.length > 0;
  // A kept draft may name a cause its writer has since deleted: then none is chosen.
  const known = hasCauses && causes.some((c) => c.comment.id === value.causeId) ? value.causeId : '';
  const otherReason = value.otherReason ?? '';
  const count = value.count ?? '';
  const now = value.now ?? '';
  // A reason written while the issue had no causes stays in sight when one is named meanwhile.
  const choseOther = short && hasCauses && (value.causeId === OTHER_CHOICE || (!value.causeId && !!otherReason.trim()));
  const causeId = choseOther ? OTHER_CHOICE : known;
  const chosen = !short && causeId ? causes.find((c) => c.comment.id === causeId) ?? null : null;
  const showList = hasCauses && (!chosen || choosing);

  const set = (patch: Partial<SolutionDraft>) => {
    draft.setValue((was) => ({ ...was, ...patch }));
    setFailure(null);
  };
  const filled = (...fields: Field[]) => setMissing((was) => was.filter((f) => !fields.includes(f)));

  const close = () => {
    setMissing([]);
    setFailure(null);
    setChoosing(false);
    onClose();
  };

  const isClosed = closed || refusedClosed;

  const handleSubmit = async () => {
    if (submitting || isClosed) return;
    const shortInput = { text: value.text, hasCauses, causeId, otherReason, steps, count, now };
    const gaps: Field[] = [];
    if (short) {
      gaps.push(...shortSolutionGaps(shortInput));
    } else {
      if (hasCauses && !causeId) gaps.push('cause');
      if (!value.text.trim()) gaps.push('text');
      if (!steps.some((s) => s.trim())) gaps.push('steps');
    }
    const links = checkSources(sources);
    if (links.bad.length > 0) setSourceTry((n) => n + 1);
    setMissing(gaps);
    setFailure(null);
    if (gaps.length > 0) {
      setGoTo((was) => ({ field: gaps[0], press: (was?.press ?? 0) + 1 }));
      return;
    }
    if (links.bad.length > 0) return;
    setSubmitting(true);
    try {
      const unsaved = await onSubmit(short ? { ...shortSolutionFields(shortInput), sources: links.sources } : {
        text: value.text.trim(),
        commitments: steps.map((s) => s.trim()).filter(Boolean),
        metrics: signMetrics(signs),
        sources: links.sources,
        causeId: hasCauses ? causeId : '',
      });
      if (unsaved) {
        setFailure(unsaved);
        return;
      }
      draft.clear();
      close();
    } catch (err) {
      reportError('AddSolutionForm', err);
      // The contract's own refusal once the vote has started (`solutionsOpen`).
      if (/solutions are closed/i.test(err instanceof Error ? err.message : String(err))) setRefusedClosed(true);
      else setFailure(failureText({ state: 'notSaved' }, err, t));
    } finally {
      setSubmitting(false);
    }
  };

  const fieldName: Record<Field, string> = {
    cause: t('pathway.solutions.missingCause', 'the cause it answers'),
    text: t('pathway.solutions.missingText', 'your solution'),
    steps: t('pathway.solutions.missingSteps', 'at least one step'),
    reason: t('council.s.missingReason', 'what it answers'),
    count: t('council.s.missingCount', 'what we will count'),
    now: t('council.s.missingNow', 'where it is now'),
  };
  const listed = missing.map((f) => fieldName[f]);
  const fields = typeof Intl.ListFormat === 'function'
    ? new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(listed)
    : listed.join(', ');
  const missingLine = listed.length === 0
    ? null
    : short
      ? t('council.s.missing', 'Still needed: {fields}. What you typed is kept.', { fields })
      : t('pathway.solutions.missing', 'Still needed: {fields}.', { fields });
  const fieldNeed: Record<Field, string> = {
    cause: t('council.s.needCause', 'Choose what it answers.'),
    text: t('council.s.needText', 'Write your solution.'),
    steps: t('council.s.needSteps', 'Write at least one step.'),
    reason: t('council.s.needReason', 'Say what it answers.'),
    count: t('council.s.needCount', 'Say what we will count.'),
    now: t('council.s.needNow', 'Say where it is now. If nobody knows, write that.'),
  };
  const needId = (f: Field) => `${uid}-need-${f}`;
  /** What is missing, said right at the field. */
  const need = (f: Field) => (missing.includes(f) ? <p id={needId(f)} className={styles.warning}>{fieldNeed[f]}</p> : null);
  const invalid = (f: Field) => (missing.includes(f) ? { 'aria-invalid': true as const, 'aria-describedby': needId(f) } : {});
  /** The same for a box with a hint, which is always read with it. */
  const hinted = (f: Field, hintId: string) => ({
    ...invalid(f),
    'aria-describedby': missing.includes(f) ? `${hintId} ${needId(f)}` : hintId,
  });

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
          filled('cause', 'reason');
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

  /** One line for what it answers besides a named cause; the short form alone asks it. */
  const reasonBox = (label: string) => (
    <div className={styles.group}>
      <label className={styles.label} htmlFor={`${uid}-reason`}>{label}</label>
      {need('reason')}
      <input
        ref={reasonRef}
        id={`${uid}-reason`}
        className={styles.input}
        type="text"
        value={otherReason}
        maxLength={OTHER_REASON_MAX}
        onChange={(e) => {
          // The choice is kept with the words, so that emptying the box does not close it.
          set(hasCauses ? { causeId: OTHER_CHOICE, otherReason: e.target.value } : { otherReason: e.target.value });
          if (e.target.value.trim()) filled('reason');
        }}
        {...invalid('reason')}
      />
    </div>
  );

  // Asked first, or on a short issue after the solution itself.
  const causeField = hasCauses && (
    <fieldset className={styles.group}>
      <legend className={styles.label}>{t('pathway.solutions.causeLabel', 'Which cause does it answer?')}</legend>
      {need('cause')}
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
      {short && (
        <div className={styles.causeGroup}>
          <label className={styles.option}>
            <input
              type="radio"
              name={`${uid}-cause`}
              value={OTHER_CHOICE}
              checked={choseOther}
              onChange={() => {
                set({ causeId: OTHER_CHOICE });
                filled('cause');
              }}
            />
            <span className={styles.optionText}>{t('council.s.other', 'Something else')}</span>
          </label>
          {choseOther && reasonBox(t('council.s.otherLabel', 'Say what it answers instead'))}
        </div>
      )}
    </fieldset>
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
          {/* What is written while the solution is on its way would not go with it, and it can never be changed. */}
          <div className={styles.form} inert={submitting}>
            {!short && showList && causeField}
            {short && !hasCauses && (
              <p className={styles.note}>
                {causesUnread
                  ? t('council.s.causesUnread', 'The causes did not load, so you cannot choose one. Say below what your solution answers. This can never be changed, so you can also close this, wait and try again. What you typed is kept.')
                  : t('council.s.noCauses', 'No causes have been named yet.')}
              </p>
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
              {need('text')}
              <textarea
                ref={textRef}
                id={`${uid}-text`}
                className={styles.textarea}
                value={value.text}
                maxLength={TEXT_MAX}
                rows={4}
                onChange={(e) => {
                  set({ text: e.target.value });
                  if (e.target.value.trim()) filled('text');
                }}
                {...invalid('text')}
              />
              {value.text.length >= TEXT_COUNT_FROM && (
                <p className={styles.counter}>
                  {t('pathway.solutions.textCount', '{n} of {max} characters', { n: value.text.length, max: TEXT_MAX })}
                </p>
              )}
            </div>

            {short && (hasCauses ? causeField : reasonBox(t('council.s.otherLabelNoCause', 'What does it answer?')))}

            <fieldset className={styles.group}>
              <legend className={styles.label}>{t('pathway.solutions.stepsLabel', 'Who needs to do what? One step per box.')}</legend>
              {short && (
                <p id={`${uid}-steps-hint`} className={styles.hint}>
                  {t('council.s.stepsHint', 'For example: our network trains the committees.')}
                </p>
              )}
              {need('steps')}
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
                      if (e.target.value.trim()) filled('steps');
                    }}
                    {...(i !== 0 ? {} : short ? hinted('steps', `${uid}-steps-hint`) : invalid('steps'))}
                  />
                </div>
              ))}
            </fieldset>

            {short ? (
              <>
                <div className={styles.group}>
                  <label className={styles.label} htmlFor={`${uid}-count`}>{t('council.s.countLabel', 'What will we count to know it worked?')}</label>
                  <p id={`${uid}-count-hint`} className={styles.hint}>
                    {t('council.s.countHint', 'For example: schools with working safe water.')}
                  </p>
                  {need('count')}
                  <input
                    ref={countRef}
                    id={`${uid}-count`}
                    className={styles.input}
                    type="text"
                    value={count}
                    maxLength={COUNT_MAX}
                    onChange={(e) => {
                      set({ count: e.target.value });
                      if (e.target.value.trim()) filled('count');
                    }}
                    {...hinted('count', `${uid}-count-hint`)}
                  />
                </div>
                <div className={styles.group}>
                  <label className={styles.label} htmlFor={`${uid}-now`}>{t('council.s.nowLabel', 'Where is it now?')}</label>
                  <p id={`${uid}-now-hint`} className={styles.hint}>
                    {t('council.s.nowHint', 'For example: 3 of 14. If nobody knows yet, write that.')}
                  </p>
                  {need('now')}
                  <input
                    ref={nowRef}
                    id={`${uid}-now`}
                    className={styles.input}
                    type="text"
                    value={now}
                    maxLength={NOW_MAX}
                    onChange={(e) => {
                      set({ now: e.target.value });
                      if (e.target.value.trim()) filled('now');
                    }}
                    {...hinted('now', `${uid}-now-hint`)}
                  />
                </div>
              </>
            ) : (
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
            )}

            <div className={styles.group}>
              <p className={styles.label}>{t('pathway.solutions.sourcesLabel', 'Sources (optional)')}</p>
              <SourcesInput value={sources} onChange={(next) => set({ sources: next })} attempt={sourceTry} />
            </div>
          </div>

          <p className={styles.note}>
            {short
              ? t('council.s.final', 'Once added, a solution cannot be changed or deleted. If it wins, your name is shown with the result.')
              : t('pathway.solutions.final', 'Once added, a solution cannot be changed or deleted. If it wins, your name is printed on the mandate.')}
          </p>
          <p className={styles.note}>
            {t('mechanisms.approval.recorded', 'Recorded under your account. Anyone who can read this issue can look it up.')}
          </p>
          {isClosed && (
            <p className={styles.warning}>
              {t('pathway.solutions.closedKept', 'Solutions closed when the vote started. Your text is kept on this page: copy it if you want it.')}
            </p>
          )}
          <div role="status">{missingLine && <p className={styles.warning}>{missingLine}</p>}</div>
          {failure && <p role="alert" className={styles.error}>{failure}</p>}
          <div className={styles.actions}>
            {draft.hasText && (
              <Button variant="secondary" disabled={submitting} onClick={() => draft.requestClose(close)}>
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
