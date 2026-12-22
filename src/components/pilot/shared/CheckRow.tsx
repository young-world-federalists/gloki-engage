import React, { useId } from 'react';
import clsx from 'clsx';
import styles from './CheckRow.module.scss';

interface CheckRowProps {
  /** Translated. */
  label: React.ReactNode;
  /** A line under the label, translated. */
  description?: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** A checkbox with its words; the whole row can be tapped. */
const CheckRow: React.FC<CheckRowProps> = ({ label, description, checked, onChange, disabled, className }) => {
  const id = useId();
  return (
    <label className={clsx(styles.row, checked && styles.checked, disabled && styles.disabled, className)}>
      <input
        type="checkbox"
        className={styles.box}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-labelledby={`${id}-label`}
        aria-describedby={description != null ? `${id}-description` : undefined}
      />
      <span className={styles.words}>
        <span id={`${id}-label`} className={styles.label}>{label}</span>
        {description != null && <span id={`${id}-description`} className={styles.description}>{description}</span>}
      </span>
    </label>
  );
};

export default CheckRow;
