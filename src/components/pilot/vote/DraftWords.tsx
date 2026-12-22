import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import clsx from 'clsx';
import { useT } from '../../../i18n';
import type { DraftText } from '../../../services/pilot';
import styles from './vote.module.scss';

/** A draft on the ballot: its title, and its full text opened in place. */
const DraftWords: React.FC<{ draft: DraftText; titleId: string }> = ({ draft, titleId }) => {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <h3 id={titleId} className={styles.draftTitle} dir="auto">{draft.title}</h3>
      <button
        type="button"
        id={`${id}-button`}
        className={styles.reveal}
        aria-expanded={open}
        aria-controls={`${id}-text`}
        aria-labelledby={`${id}-button ${titleId}`}
        onClick={() => setOpen(!open)}
      >
        {open ? t('pilot.vote.draft.close', 'Close the text') : t('pilot.vote.draft.open', 'Read the full text')}
        <ChevronDown size={18} aria-hidden className={clsx(open && styles.turned)} />
      </button>
      <div id={`${id}-text`} className={styles.draftBody} dir="auto" hidden={!open}>{draft.body}</div>
    </div>
  );
};

export default DraftWords;
