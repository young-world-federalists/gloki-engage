import React, { useId } from 'react';
import clsx from 'clsx';
import { CircleAlert } from 'lucide-react';
import { useT } from '../../../i18n';
import styles from './Field.module.scss';

interface FieldProps {
  /** Translated. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** A line under the label, translated. */
  hint?: React.ReactNode;
  /** What is wrong, translated. Marks the field as invalid. */
  error?: string | null;
  /** Shows a counter. The field takes a longer text and says so; it never cuts it. */
  limit?: number;
  /** What the counter counts, when that is more than this field's text (default `value.length`). */
  count?: number;
  multiline?: boolean;
  /** Height of a multiline field, in lines. Default 4. */
  rows?: number;
  type?: 'text' | 'email' | 'url' | 'number' | 'date' | 'time' | 'datetime-local';
  placeholder?: string;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  disabled?: boolean;
  /** Says so beside the label. A form that shows its own errors is `noValidate`. */
  required?: boolean;
  /** The control's id, for a page that moves focus to it. */
  id?: string;
  className?: string;
}

/** The counter starts to warn at this share of the limit. */
const NEAR = 0.9;

/** A labelled text input, or a textarea with `multiline`. */
const Field: React.FC<FieldProps> = ({
  label, value, onChange, hint, error, limit, count = value.length, multiline, rows = 4, type = 'text',
  placeholder, autoComplete, inputMode, disabled, required, id, className,
}) => {
  const t = useT();
  const own = useId();
  const controlId = id ?? own;
  const over = limit !== undefined && count > limit;
  const near = limit !== undefined && !over && count >= limit * NEAR;

  const describedBy = [
    hint != null && `${own}-hint`,
    error && `${own}-error`,
    limit !== undefined && `${own}-count`,
  ].filter(Boolean).join(' ');

  const shared = {
    id: controlId,
    value,
    placeholder,
    autoComplete,
    inputMode,
    disabled,
    required,
    dir: 'auto',
    className: clsx(styles.control, multiline && styles.multiline),
    'aria-invalid': !!error || over || undefined,
    'aria-describedby': describedBy || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
  };

  return (
    <div className={clsx(styles.field, className)}>
      <label htmlFor={controlId} className={styles.label}>
        {label}
        {/* A screen reader hears it from the control. */}
        {required && <span aria-hidden className={styles.required}> {t('pilot.shared.field.required', '(required)')}</span>}
      </label>
      {hint != null && <p id={`${own}-hint`} className={styles.hint}>{hint}</p>}
      {multiline ? <textarea {...shared} rows={rows} /> : <input {...shared} type={type} />}
      {error && (
        <p id={`${own}-error`} className={styles.error} role="alert">
          <CircleAlert size={16} aria-hidden className={styles.errorIcon} />
          <span>{error}</span>
        </p>
      )}
      {limit !== undefined && (
        <>
          <p id={`${own}-count`} className={clsx(styles.count, near && styles.near, over && styles.over)}>
            {over
              ? t('pilot.shared.field.over', '{n} of {limit} characters. Too long by {extra}.', { n: count, limit, extra: count - limit })
              : t('pilot.shared.field.count', '{n} of {limit} characters', { n: count, limit })}
          </p>
          {/* Said once when the state changes, not at every key. */}
          <span className={styles.srOnly} role="status">
            {over
              ? t('pilot.shared.field.overSpoken', 'The text is too long.')
              : near ? t('pilot.shared.field.nearSpoken', 'You are close to the limit.') : ''}
          </span>
        </>
      )}
    </div>
  );
};

export default Field;
