import React from 'react';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { usePledgeForm } from '../../hooks/usePledgeForm';
import {
  PLEDGE_MAX,
  WHOLE_RESULT,
  newPledge,
  type PledgeEvery,
  type PledgeField,
  type PledgeForm,
  type PledgeShow,
} from '../../services/pathway/pledges';
import { publicNameFor } from '../../utils/displayName';
import { Field, PledgeFormSheet, WhoSees } from './PledgeFields';
import { FIELD_DAY_MAX, dayAfter } from './pledgeDays';
import styles from './pledges.module.scss';

export interface PledgeSheetProps {
  open: boolean;
  /** Closes it; focus goes back to the button that opened it. */
  onClose: () => void;
  issueId: string;
  /** The winning solution's steps, in its own order. */
  steps: readonly string[];
  /** Who follows up (`usePledges().starter`). */
  starter: string;
  starterIsMe: boolean;
  /** Null when not known: the form then says "everyone who can read this issue". */
  membersOnly: boolean | null;
  /** `usePledges().send`. */
  onSend: (value: string) => Promise<void>;
}

const ORDER: readonly PledgeField[] = ['part', 'text', 'scope', 'cond', 'by'];
const EVERY: readonly PledgeEvery[] = ['1m', '3m', '6m', 'once'];
/** A step longer than this is cut off in a phone's list: it is written out below. */
const STEP_FITS = 36;

/**
 * "Pledge to act": one person's promise to do one part of the result. What is typed is kept
 * through a reload and a failed send; before the button it always says who sees it.
 */
const PledgeSheet: React.FC<PledgeSheetProps> = ({ open, ...rest }) => (open ? <PledgeFormBody {...rest} /> : null);

const PledgeFormBody: React.FC<Omit<PledgeSheetProps, 'open'>> = ({ onClose, issueId, steps, starter, starterIsMe, membersOnly, onSend }) => {
  const { t } = useI18n();
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profile = useAppSelector((s) => (publicKey ? s.communities.profiles[publicKey] : undefined));

  // The names as the page would show them. A name that repeats another is left out.
  const fullName = publicNameFor(profile);
  const member = t('council.r.form.showMember', 'A member');
  const names: { value: PledgeShow; label: string }[] = [
    { value: 'full' as const, label: fullName },
    { value: 'first' as const, label: fullName.split(/\s+/)[0] },
    { value: 'member' as const, label: member },
  ].filter((n, i, all) => n.label && all.findIndex((other) => other.label === n.label) === i);
  const shownAs = (show: PledgeShow): PledgeShow => (names.some((n) => n.value === show) ? show : names[0].value);
  const partOf = (part: number | null): number | null => {
    if (steps.length === 0) return WHOLE_RESULT;
    if (steps.length === 1) return 0;
    return part !== null && part >= 0 && part < steps.length ? part : null;
  };

  const form = usePledgeForm<PledgeForm>({
    issueId,
    form: 'pledge',
    empty: { part: null, text: '', scope: '', cond: '', by: '', every: '1m', show: 'full' },
    typed: (v) => [v.text, v.scope, v.cond, v.by].some((s) => s.trim() !== ''),
    // As the sheet shows them: a kept draft may name a step or a name there no longer is.
    check: (v, today) => newPledge({ ...v, part: partOf(v.part), show: shownAs(v.show) }, today),
    order: ORDER,
    send: onSend,
    onClose,
    sent: t('council.r.form.sent', 'Your pledge is on the page.'),
    failed: (detail) => t('council.r.form.failed', 'We could not confirm that the pledge was sent. What you wrote is still here. Check the list before you try again. {detail}', { detail }),
  });
  const { value, set, wrong } = form;
  const part = partOf(value.part);
  const long = (max: number) => t('council.r.form.errLong', 'Make it shorter: at most {max} characters.', { max });
  const every: Record<PledgeEvery, string> = {
    '1m': t('council.r.form.every.1m', 'Every month'),
    '3m': t('council.r.form.every.3m', 'Every 3 months'),
    '6m': t('council.r.form.every.6m', 'Every 6 months'),
    once: t('council.r.form.every.once', 'Once, when done'),
  };

  return (
    <PledgeFormSheet form={form} title={t('council.r.pledge.button', 'Pledge to act')} sendLabel={t('council.r.form.send', 'Make the pledge')}>
      {steps.length > 0 && (
        <Field
          form={form}
          field="part"
          label={t('council.r.form.part', 'Which part?')}
          error={wrong.part && t('council.r.form.errPart', 'Choose the part you will do.')}
        >
          {(control) => (
            <>
              <select
                {...control}
                className={styles.input}
                value={part ?? ''}
                onChange={(e) => set({ part: e.target.value === '' ? null : Number(e.target.value) })}
              >
                {steps.length > 1 && <option value="">{t('council.r.form.partChoose', 'Choose a part')}</option>}
                {steps.map((step, i) => <option key={i} value={i}>{step}</option>)}
              </select>
              {part !== null && steps[part].length > STEP_FITS && <p className={styles.words}>{steps[part]}</p>}
            </>
          )}
        </Field>
      )}
      <Field
        form={form}
        field="text"
        label={t('council.r.form.text', 'What will you do?')}
        hint={t('council.r.form.textHint', 'One sentence.')}
        error={wrong.text && (wrong.text === 'long' ? long(PLEDGE_MAX.text) : t('council.r.form.errText', 'Say what you will do.'))}
      >
        {(control) => <textarea {...control} className={styles.textarea} rows={3} value={value.text} onChange={(e) => set({ text: e.target.value })} />}
      </Field>
      <Field
        form={form}
        field="scope"
        label={t('council.r.form.scope', 'How much of it? (optional)')}
        hint={t('council.r.form.scopeHint', 'For example: 2 of the 14 schools')}
        error={wrong.scope && long(PLEDGE_MAX.scope)}
      >
        {(control) => <input {...control} type="text" className={styles.input} value={value.scope} onChange={(e) => set({ scope: e.target.value })} />}
      </Field>
      <Field
        form={form}
        field="cond"
        label={t('council.r.form.cond', 'Only if (optional)')}
        hint={t('council.r.form.condHint', 'For example: we get the grant in March')}
        error={wrong.cond && long(PLEDGE_MAX.cond)}
      >
        {(control) => <input {...control} type="text" className={styles.input} value={value.cond} onChange={(e) => set({ cond: e.target.value })} />}
      </Field>
      <Field
        form={form}
        field="by"
        label={t('council.r.form.by', 'By when?')}
        error={wrong.by && t('council.r.form.errBy', 'Pick a day after today.')}
      >
        {(control) => (
          <input {...control} type="date" className={styles.input} min={dayAfter(form.today)} max={FIELD_DAY_MAX} value={value.by} onChange={(e) => set({ by: e.target.value })} />
        )}
      </Field>
      <div className={styles.group}>
        <label htmlFor={`${form.idOf('by')}-every`} className={styles.label}>{t('council.r.form.every', 'Updates')}</label>
        <select
          id={`${form.idOf('by')}-every`}
          className={styles.input}
          disabled={form.sending}
          value={value.every}
          onChange={(e) => set({ every: e.target.value as PledgeEvery })}
        >
          {EVERY.map((e) => <option key={e} value={e}>{every[e]}</option>)}
        </select>
      </div>
      <div className={styles.group}>
        <label htmlFor={`${form.idOf('by')}-show`} className={styles.label}>{t('council.r.form.show', 'Show my name as')}</label>
        <select
          id={`${form.idOf('by')}-show`}
          className={styles.input}
          disabled={form.sending}
          aria-describedby={`${form.idOf('by')}-show-note`}
          value={shownAs(value.show)}
          onChange={(e) => set({ show: e.target.value as PledgeShow })}
        >
          {names.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
        </select>
        <p id={`${form.idOf('by')}-show-note`} className={styles.hint}>
          {t('council.r.form.showNote', 'This changes what the page shows. The record still holds your account, so whoever runs a node, or reads the record itself, can see that the pledge is yours.')}
        </p>
      </div>
      <div className={styles.notes}>
        <WhoSees membersOnly={membersOnly} />
        <p className={styles.note}>{t('council.r.form.canChange', 'You can move the date, pause the pledge or end it.')}</p>
        <p className={styles.note}>
          {starterIsMe
            ? t('council.r.form.lateYou', 'If an update is late, the page says so with the date.')
            : t('council.r.form.late', 'If an update is late, the page says so with the date, and {starter} follows up.', { starter })}
        </p>
        <p className={styles.note}>{t('council.r.form.self', 'You pledge for yourself. An organisation will pledge with its own account, later.')}</p>
      </div>
    </PledgeFormSheet>
  );
};

export default PledgeSheet;
