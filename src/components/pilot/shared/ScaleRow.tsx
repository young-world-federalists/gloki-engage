import React, { useId } from 'react';
import clsx from 'clsx';
import { useT } from '../../../i18n';
import styles from './ScaleRow.module.scss';

interface ScaleRowProps {
  /** The sentence to agree or disagree with, translated. */
  statement: React.ReactNode;
  /** 1 (strongly disagree) to 5 (strongly agree); null while unanswered. */
  value: number | null;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
}

const POINTS = [1, 2, 3, 4, 5] as const;

/** One statement answered on five points. Native radios: arrow keys move, Tab leaves. */
const ScaleRow: React.FC<ScaleRowProps> = ({ statement, value, onChange, disabled, className }) => {
  const t = useT();
  const id = useId();
  const low = t('pilot.shared.scale.low', 'Strongly disagree');
  const high = t('pilot.shared.scale.high', 'Strongly agree');
  const spoken = (n: number) => (n === 1 ? `1, ${low}` : n === 5 ? `5, ${high}` : String(n));

  return (
    <div role="radiogroup" aria-labelledby={`${id}-statement`} className={clsx(styles.scale, className)}>
      <p id={`${id}-statement`} className={styles.statement}>{statement}</p>
      <div className={styles.points}>
        {POINTS.map((n) => (
          <label key={n} className={clsx(styles.point, value === n && styles.chosen, disabled && styles.disabled)}>
            <input
              type="radio"
              className={styles.radio}
              name={id}
              value={n}
              checked={value === n}
              disabled={disabled}
              onChange={() => onChange(n)}
              aria-label={spoken(n)}
            />
            <span aria-hidden>{n}</span>
          </label>
        ))}
      </div>
      <div className={styles.ends} aria-hidden>
        <span>{low}</span>
        <span className={styles.high}>{high}</span>
      </div>
    </div>
  );
};

export default ScaleRow;
