import React from 'react';
import { ChevronDown, CircleAlert, CircleCheck } from 'lucide-react';
import { useT } from '../../../i18n';
import styles from './Result.module.scss';

interface DraftTextProps {
  /** The line to tap, translated or a draft's title. */
  label: React.ReactNode;
  body: string;
  /** Whether this is the text the ballot was made for; undefined when not checked. */
  matches?: boolean;
}

/** Whether a text is the ballot's; nothing when it was not checked. */
export const TextMark: React.FC<{ matches?: boolean }> = ({ matches }) => {
  const t = useT();
  if (matches === undefined) return null;
  return matches ? (
    <span className={styles.match}>
      <CircleCheck size={16} aria-hidden />
      {t('pilot.result.text.matches', 'Same text as on the ballot')}
    </span>
  ) : (
    <span className={styles.mismatch}>
      <CircleAlert size={16} aria-hidden />
      {t('pilot.result.text.differs', 'Not the text the ballot was made for. Do not rely on it.')}
    </span>
  );
};

/** A draft's full text behind one tap. A text that is not the ballot's says so without a tap. */
const DraftText: React.FC<DraftTextProps> = ({ label, body, matches }) => {
  const t = useT();
  return (
    <details className={styles.draft}>
      <summary className={styles.draftSummary}>
        <span className={styles.draftLabel}>
          <span dir="auto">{label}</span>
          <TextMark matches={matches} />
        </span>
        <ChevronDown size={20} aria-hidden className={styles.chevron} />
      </summary>
      <div className={styles.draftBody} dir="auto">{body || t('pilot.result.text.missing', 'This text is missing from the published result.')}</div>
    </details>
  );
};

export default DraftText;
