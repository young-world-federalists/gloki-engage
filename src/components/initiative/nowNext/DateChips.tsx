// Chips for a date ("In 5 days", "Pick a date"), shared by the planned date,
// the vote's closing time and its later changes. Radio buttons under the hood:
// one choice, arrow keys move between them. The chosen moment is shown in the
// reader's time with its zone (the sheet passes the preview).
import { useId } from 'react';
import { localText, type DateChip, type DatePick } from './dates';
import styles from './nowNext.module.scss';

export interface DateChipsProps {
  legend: string;
  chips: DateChip[];
  value: DatePick;
  onChange: (next: DatePick) => void;
  /** "Pick a date" / "Pick a date and time". */
  pickLabel: string;
  /** The picker's own label, read by screen readers and shown above it. */
  fieldLabel: string;
  withTime: boolean;
  /** A chip to say there is no date, when that is allowed. */
  noneLabel?: string;
  /** The earliest the picker offers (ISO). */
  min?: string;
  /** The chosen moment in the reader's words ("Voting closes Fri 9 Jan, 18:00 EAT."). */
  preview?: string | null;
  help?: string;
  error?: string | null;
  disabled?: boolean;
}

export default function DateChips({
  legend, chips, value, onChange, pickLabel, fieldLabel, withTime, noneLabel, min, preview, help, error, disabled,
}: DateChipsProps) {
  const name = useId();
  const fieldId = useId();
  const noteId = useId();
  const picking = value.kind === 'pick';
  return (
    <fieldset className={styles.section} disabled={disabled} aria-describedby={help || preview || error ? noteId : undefined}>
      <legend className={styles.sectionHeading}>{legend}</legend>
      <div className={styles.chips}>
        {chips.map((chip) => (
          <label key={chip.id} className={styles.chip}>
            <input
              type="radio"
              name={name}
              checked={value.kind === 'chip' && value.id === chip.id}
              onChange={() => onChange({ kind: 'chip', id: chip.id })}
            />
            {chip.label}
          </label>
        ))}
        <label className={styles.chip}>
          <input
            type="radio"
            name={name}
            checked={picking}
            onChange={() => onChange({ kind: 'pick', text: picking ? value.text : '' })}
          />
          {pickLabel}
        </label>
        {noneLabel && (
          <label className={styles.chip}>
            <input type="radio" name={name} checked={value.kind === 'none'} onChange={() => onChange({ kind: 'none' })} />
            {noneLabel}
          </label>
        )}
      </div>
      {picking && (
        <>
          <label className={styles.fieldLabel} htmlFor={fieldId}>{fieldLabel}</label>
          <input
            id={fieldId}
            className={styles.field}
            type={withTime ? 'datetime-local' : 'date'}
            value={value.text}
            min={min ? localText(min, withTime) : undefined}
            onChange={(e) => onChange({ kind: 'pick', text: e.target.value })}
            aria-invalid={error ? true : undefined}
          />
        </>
      )}
      <div id={noteId}>
        {preview && <p className={styles.sheetNoteInk}>{preview}</p>}
        {help && <p className={styles.sheetNote}>{help}</p>}
        {error && <p className={styles.errorNote}>{error}</p>}
      </div>
    </fieldset>
  );
}
