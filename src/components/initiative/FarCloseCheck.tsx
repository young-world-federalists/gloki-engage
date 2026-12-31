import React from 'react';
import { useI18n } from '../../i18n';
import styles from './FarCloseCheck.module.scss';

interface FarCloseCheckProps {
  /** How far off the closing time is (services/pathway/farClose.ts). */
  days: number;
  /** The closing time in the reader's words, with its year. */
  date: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}

/** Asks whether a closing time months away is meant, before a form takes it. */
const FarCloseCheck: React.FC<FarCloseCheckProps> = ({ days, date, checked, onChange, disabled }) => {
  const { t, tn } = useI18n();
  return (
    <div className={styles.check}>
      <p className={styles.note}>
        {tn('pathway.voteSetup.farClose', days, {
          one: 'Voting would stay open until {date}. That is {n} day from now.',
          other: 'Voting would stay open until {date}. That is {n} days from now.',
        }, { date })}
      </p>
      <label className={styles.label}>
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
        <span>{t('pathway.voteSetup.farCloseYes', 'Yes, this is the closing time I want.')}</span>
      </label>
    </div>
  );
};

export default FarCloseCheck;
