import React, { useId } from 'react';
import clsx from 'clsx';
import styles from './RadioRows.module.scss';

interface RadioRowsProps<T extends string> {
  /** The question, translated. */
  legend: React.ReactNode;
  /** The question is already the heading above: said to a screen reader only. */
  hideLegend?: boolean;
  options: { value: T; label: React.ReactNode; detail?: React.ReactNode }[];
  value: T | null;
  onChange: (value: T) => void;
  disabled?: boolean;
}

/** One of several, as large rows. Native radios: arrow keys move, Tab leaves. */
function RadioRows<T extends string>({ legend, hideLegend, options, value, onChange, disabled }: RadioRowsProps<T>) {
  const id = useId();
  return (
    <fieldset className={styles.rows} disabled={disabled}>
      <legend className={hideLegend ? styles.srOnly : styles.legend} tabIndex={-1} data-question>{legend}</legend>
      {options.map((option) => (
        <label key={option.value} className={clsx(styles.row, value === option.value && styles.chosen)}>
          <input
            type="radio"
            name={id}
            className={styles.dot}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            aria-labelledby={`${id}-${option.value}`}
            aria-describedby={option.detail != null ? `${id}-${option.value}-detail` : undefined}
          />
          <span className={styles.words}>
            <span id={`${id}-${option.value}`}>{option.label}</span>
            {option.detail != null && <span id={`${id}-${option.value}-detail`} className={styles.detail}>{option.detail}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export default RadioRows;
