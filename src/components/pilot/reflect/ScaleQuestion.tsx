import React, { useId } from 'react';
import clsx from 'clsx';
import { useT } from '../../../i18n';
import { research, type ScaleId } from '../../../services/pilot';
import styles from './ScaleQuestion.module.scss';

interface ScaleQuestionProps {
  /** The statement or question, translated. */
  legend: string;
  scale: ScaleId;
  value: number | null;
  onChange: (value: number) => void;
}

/**
 * One survey item answered on a scale. Up to seven points stand side by side;
 * a longer scale is a list, so that a point stays wide enough to tap. A screen
 * reader hears every point with its words. Native radios: arrow keys move.
 */
const ScaleQuestion: React.FC<ScaleQuestionProps> = ({ legend, scale, value, onChange }) => {
  const t = useT();
  const id = useId();
  const points = research.SCALES[scale].map((p, i) => ({ n: i + 1, words: t(p.textKey, p.text) }));
  const list = points.length > 7;
  return (
    <fieldset className={styles.scale}>
      <legend className={styles.legend} tabIndex={-1} data-question>{legend}</legend>
      <div className={clsx(list ? styles.list : styles.row, points.length > 5 && styles.close)}>
        {points.map(({ n, words }) => (
          <label key={n} className={clsx(styles.point, value === n && styles.chosen)}>
            <input
              type="radio"
              className={styles.radio}
              name={id}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              aria-label={`${n}, ${words}`}
            />
            <span aria-hidden className={styles.number}>{n}</span>
            {list && <span aria-hidden>{words}</span>}
          </label>
        ))}
      </div>
      {!list && (
        <div className={styles.ends} aria-hidden>
          <span>{points[0].words}</span>
          <span className={styles.high}>{points[points.length - 1].words}</span>
        </div>
      )}
    </fieldset>
  );
};

export default ScaleQuestion;
