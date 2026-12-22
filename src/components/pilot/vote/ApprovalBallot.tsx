import React, { useId } from 'react';
import clsx from 'clsx';
import { Square, SquareCheck } from 'lucide-react';
import { Card } from '../../shared';
import { useT } from '../../../i18n';
import type { Draft } from '../../../services/pilot';
import DraftWords from './DraftWords';
import styles from './vote.module.scss';

interface ApprovalBallotProps {
  drafts: Draft[];
  approved: number[];
  onChange: (approved: number[]) => void;
}

const ApprovalBallot: React.FC<ApprovalBallotProps> = ({ drafts, approved, onChange }) => {
  const t = useT();
  const id = useId();
  return (
    <>
      <p className={styles.lead}>{t('pilot.vote.approval.lead', 'Approve as many as you like. Approving one draft takes nothing away from another.')}</p>
      <ul className={styles.drafts}>
        {drafts.map((draft) => {
          const on = approved.includes(draft.id);
          return (
            <Card as="li" key={draft.id} className={clsx(styles.draft, on && styles.chosen)}>
              <DraftWords draft={draft} titleId={`${id}-${draft.id}`} />
              <button
                type="button"
                id={`${id}-${draft.id}-approve`}
                className={clsx(styles.approve, on && styles.approveOn)}
                aria-pressed={on}
                aria-labelledby={`${id}-${draft.id}-approve ${id}-${draft.id}`}
                onClick={() => onChange(drafts.map((d) => d.id).filter((d) => (d === draft.id ? !on : approved.includes(d))))}
              >
                {on ? <SquareCheck size={22} aria-hidden /> : <Square size={22} aria-hidden />}
                {t('pilot.vote.approval.approve', 'Approve')}
              </button>
            </Card>
          );
        })}
      </ul>
      <p className={styles.tally} role="status">
        {t('pilot.vote.approval.tally', 'You approve {n} of {all}.', { n: approved.length, all: drafts.length })}
      </p>
    </>
  );
};

export default ApprovalBallot;
