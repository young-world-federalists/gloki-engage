import React from 'react';
import { TextMark } from './DraftText';
import { useT } from '../../../i18n';
import styles from './Result.module.scss';

/** The chosen draft's words, open: this is what people come to read. */
const ChosenText: React.FC<{ body: string; matches?: boolean }> = ({ body, matches }) => {
  const t = useT();
  return (
    <div className={styles.chosenText}>
      <div className={styles.chosenBody} dir="auto">{body || t('pilot.result.text.missing', 'This text is missing from the published result.')}</div>
      <TextMark matches={matches} />
    </div>
  );
};

export default ChosenText;
