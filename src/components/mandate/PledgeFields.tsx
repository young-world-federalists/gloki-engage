// The parts the three pledge sheets are made of (a pledge, an update, a change): the sheet
// with its button after the last field, and a field with its hint and its error tied to it.
import React from 'react';
import { Button, DiscardDraftDialog, Modal } from '../shared';
import { useI18n } from '../../i18n';
import type { PledgeFormState } from '../../hooks/usePledgeForm';
import type { PledgeField } from '../../services/pathway/pledges';
import styles from './pledges.module.scss';

type Form = Pick<PledgeFormState<unknown>, 'sending' | 'failure' | 'submit' | 'close' | 'discardDialog'>;

interface PledgeFormSheetProps {
  form: Form;
  title: string;
  sendLabel: string;
  /** Nothing can be sent any more: the words stay to be read or copied. */
  closed?: boolean;
  children: React.ReactNode;
}

export const PledgeFormSheet: React.FC<PledgeFormSheetProps> = ({ form, title, sendLabel, closed, children }) => {
  const { t } = useI18n();
  return (
    <>
      <Modal isOpen onClose={form.close} fullScreen closeOnBackdrop={false} size="lg" title={title} closeLabel={t('common.close', 'Close')}>
        <div className={styles.form}>
          {children}
          {form.failure && <p className={styles.error} role="alert">{form.failure}</p>}
          <Button size="lg" fullWidth loading={form.sending} disabled={closed} onClick={form.submit}>{sendLabel}</Button>
        </div>
      </Modal>
      <DiscardDraftDialog {...form.discardDialog} />
    </>
  );
};

/** What a control needs so that its hint and its error are read with it. */
export interface ControlProps {
  id: string;
  disabled: boolean;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

interface FieldProps {
  form: Pick<PledgeFormState<unknown>, 'idOf' | 'sending'>;
  field: PledgeField;
  label: string;
  hint?: string;
  /** What is wrong with it, in words; nothing when it is right. */
  error?: string;
  children: (control: ControlProps) => React.ReactNode;
}

export const Field: React.FC<FieldProps> = ({ form, field, label, hint, error, children }) => {
  const id = form.idOf(field);
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className={styles.group}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      {hint && <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
      {children({ id, disabled: form.sending, 'aria-describedby': described || undefined, 'aria-invalid': error ? true : undefined })}
      {error && <p id={`${id}-error`} className={styles.error}>{error}</p>}
    </div>
  );
};

interface ChoicesProps<V extends string> {
  form: Pick<PledgeFormState<unknown>, 'idOf' | 'sending'>;
  field: PledgeField;
  legend: string;
  options: readonly { value: V; label: string; note?: string }[];
  value: V | null;
  onChange: (value: V) => void;
  error?: string;
}

/** One of several, each with its note: native radio buttons, the whole row a target. */
export function Choices<V extends string>({ form, field, legend, options, value, onChange, error }: ChoicesProps<V>) {
  const id = form.idOf(field);
  return (
    <fieldset className={styles.group} disabled={form.sending}>
      <legend className={styles.label}>{legend}</legend>
      <div className={styles.options}>
        {options.map((o, i) => {
          const noteId = o.note ? `${id}-${o.value}-note` : '';
          return (
            <label key={o.value} className={styles.option}>
              <input
                // The first one stands for the question: it takes the focus when the answer is missing.
                id={i === 0 ? id : undefined}
                type="radio"
                name={id}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
                aria-labelledby={`${id}-${o.value}-label`}
                aria-describedby={[noteId, error && `${id}-error`].filter(Boolean).join(' ') || undefined}
                aria-invalid={error ? true : undefined}
              />
              <span className={styles.optionText}>
                <span id={`${id}-${o.value}-label`} className={styles.optionLabel}>{o.label}</span>
                {o.note && <span id={noteId} className={styles.optionNote}>{o.note}</span>}
              </span>
            </label>
          );
        })}
      </div>
      {error && <p id={`${id}-error`} className={styles.error}>{error}</p>}
    </fieldset>
  );
}

/** Who sees what is sent, and that it stays: said before every button. Not known counts as everyone who can read it. */
export const WhoSees: React.FC<{ membersOnly: boolean | null }> = ({ membersOnly }) => {
  const { t } = useI18n();
  return (
    <>
      <p className={styles.note}>
        {membersOnly
          ? t('council.r.form.seesMembers', 'Who sees it: the members of this community.')
          : t('council.r.form.seesOpen', 'Who sees it: everyone who can read this issue.')}
      </p>
      <p className={styles.note}>{t('council.r.form.stays', 'It stays in the record of the issue.')}</p>
    </>
  );
};
