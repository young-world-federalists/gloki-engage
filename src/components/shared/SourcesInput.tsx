import React, { useEffect, useId, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { SOURCE_URL_MAX, sourceProblem, type SourceLink, type SourceProblem } from '../../utils/sources';
import { useT } from '../../i18n';
import styles from './SourcesInput.module.scss';

interface SourcesInputProps {
  /** Current rows. Empty rows are allowed while editing; caller filters on submit. */
  value: SourceLink[];
  onChange: (next: SourceLink[]) => void;
  /** Max rows offered (default 5). */
  max?: number;
  /** Optional label + hint above the rows (already translated). */
  label?: string;
  hint?: string;
  /**
   * Raised by the form each time its button is pressed while `checkSources`
   * finds something wrong. From then on each wrong row says what is wrong, and
   * each new press moves the focus to the first of them.
   */
  attempt?: number;
}

// Repeatable {url, optional label} composer, matching the CreateInitiativePage
// evidence-row pattern. Emits SourceLink[]; the caller checks it on submit
// (`checkSources`) and posts nothing while a row is wrong. Tokens-only, 44px targets, dark-aware.
const SourcesInput: React.FC<SourcesInputProps> = ({ value, onChange, max = 5, label, hint, attempt = 0 }) => {
  const t = useT();
  const id = useId();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  // Presses from before these rows were on the page (a sheet closed and opened again) do not count.
  const [before] = useState(attempt);
  const checked = attempt !== before;
  const rows = value.length > 0 ? value : [{ url: '' }];

  // A press with a wrong row: the first one takes the focus, its message in sight.
  useEffect(() => {
    if (!checked) return;
    const box = boxes.current[rows.findIndex((r) => sourceProblem(r.url, r.label))];
    box?.focus({ preventScroll: true });
    box?.parentElement?.scrollIntoView({ block: 'nearest' });
    // Only a new press moves the focus, never typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const says: Record<SourceProblem, string> = {
    notAddress: t('pathway.problem.badLink', 'This does not look like a web address.'),
    tooLong: t('sources.tooLong', 'This link is too long. It can have up to {max} characters.', { max: SOURCE_URL_MAX }),
    noLink: t('sources.noLink', 'Add the link for this label, or empty the label.'),
  };

  const update = (i: number, patch: Partial<SourceLink>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = () => onChange([...rows, { url: '' }]);
  const remove = (i: number) => {
    const next = rows.filter((_, j) => j !== i);
    onChange(next.length > 0 ? next : [{ url: '' }]);
  };

  return (
    <div className={styles.wrap}>
      {label && <p className={styles.label}>{label}</p>}
      {hint && <p className={styles.hint}>{hint}</p>}
      {rows.map((row, i) => {
        const bad = checked ? sourceProblem(row.url, row.label) : null;
        return (
        <div key={i} className={styles.row}>
          <div className={styles.inputs}>
            <input
              ref={(el) => { boxes.current[i] = el; }}
              className={styles.url}
              type="text"
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t('sources.urlPlaceholder', 'https://…')}
              value={row.url}
              aria-label={t('sources.urlLabel', 'Source link')}
              aria-invalid={!!bad || undefined}
              aria-describedby={bad ? `${id}-${i}-error` : undefined}
              onChange={(e) => update(i, { url: e.target.value })}
            />
            {bad && <p id={`${id}-${i}-error`} className={styles.error}>{says[bad]}</p>}
            <input
              className={styles.name}
              type="text"
              placeholder={t('sources.labelPlaceholder', 'Label (optional)')}
              value={row.label ?? ''}
              maxLength={120}
              aria-label={t('sources.labelFieldLabel', 'Source label (optional)')}
              onChange={(e) => update(i, { label: e.target.value })}
            />
          </div>
          {rows.length > 1 && (
            <button
              type="button"
              className={styles.remove}
              onClick={() => remove(i)}
              aria-label={t('sources.remove', 'Remove source')}
            >
              <X size={16} aria-hidden />
            </button>
          )}
        </div>
        );
      })}
      {rows.length < max && (
        <button type="button" className={styles.add} onClick={add}>
          <Plus size={16} aria-hidden />
          <span>{t('sources.add', 'Add another source')}</span>
        </button>
      )}
    </div>
  );
};

export default SourcesInput;
