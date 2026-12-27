// A row that is a switch: a label, one line under it, and the track (as DataSaverToggle).
import React, { useId } from 'react';
import clsx from 'clsx';
import { Loader2 } from 'lucide-react';
import styles from './Push.module.scss';

interface Props {
  checked: boolean;
  label: string;
  hint: string;
  /** Shows a spinner and ignores presses; the switch keeps focus. */
  busy?: boolean;
  onToggle: () => void;
}

const PushSwitch: React.FC<Props> = ({ checked, label, hint, busy, onToggle }) => {
  const labelId = useId();
  const hintId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelId}
      aria-describedby={hintId}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : onToggle}
      className={clsx(styles.switch, checked && styles.on)}
    >
      <span className={styles.switchText}>
        <span id={labelId} className={styles.switchLabel}>{label}</span>
        <span id={hintId} className={styles.switchHint}>{hint}</span>
      </span>
      {busy && <Loader2 className={styles.spinner} size={18} aria-hidden />}
      <span className={styles.track} aria-hidden>
        <span className={styles.knob} />
      </span>
    </button>
  );
};

export default PushSwitch;
