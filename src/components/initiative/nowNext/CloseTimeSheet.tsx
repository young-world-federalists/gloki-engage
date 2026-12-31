// "Change the closing time" (PLAN.md 5.2 W1-B, 5.5.3): an open vote with a
// fixed close, later times only. Each change is kept in the plan and the box
// says "Closing time moved to {date} by {name}." (progress()).
import { useState } from 'react';
import { useI18n } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { PlanRefused, saveCloseChange } from '../../../services/contracts/issuePlan';
import { errorKind, errorText } from '../../../services/errorText';
import { closingTime } from '../../../services/pathway/plan';
import { voteNow } from '../../../services/pathway/voteClock';
import { BOX, msgText } from '../../../services/pathway/progressMessages';
import { Button, Modal } from '../../shared';
import FarCloseCheck from '../FarCloseCheck';
import { farCloseDays } from '../../../services/pathway/farClose';
import DateChips from './DateChips';
import { localText, pickedMoment, type DateChip, type DatePick } from './dates';
import type { NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';

export interface CloseTimeSheetProps {
  open: boolean;
  onClose: () => void;
  state: NowNextState;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function Body({ onClose, state }: Omit<CloseTimeSheetProps, 'open'>) {
  const { t, tn } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const { format } = state;
  const current = state.votePlan.kind === 'plan' ? closingTime(state.votePlan.plan) : null;
  const currentMs = current ? Date.parse(current) : NaN;
  const chips: DateChip[] = Number.isNaN(currentMs) ? [] : [
    { id: '1', label: t('pathway.nowNext.dayLater', '1 day later'), iso: new Date(currentMs + DAY_MS).toISOString() },
    { id: '3', label: t('pathway.nowNext.daysLater3', '3 days later'), iso: new Date(currentMs + 3 * DAY_MS).toISOString() },
  ];
  const [pick, setPick] = useState<DatePick>({ kind: 'chip', id: '1' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const moment = pickedMoment(pick, chips, true);
  const notLater = typeof moment === 'string' && !(Date.parse(moment) > currentMs);

  // Months away may be a slip, and the time can never move back.
  const [openedAt] = useState(() => Date.now());
  const farDays = typeof moment === 'string' && !notLater ? farCloseDays(moment, openedAt) : null;
  const [farFor, setFarFor] = useState<string | null>(null);

  const save = async () => {
    if (!serverUrl || !publicKey || saving || typeof moment !== 'string') return;
    setSaving(true);
    setError(null);
    try {
      await saveCloseChange(serverUrl, publicKey, state.issueId, { at: new Date(voteNow()).toISOString(), by: publicKey, closesAt: moment });
      await state.snapshot.refresh();
      onClose();
    } catch (err) {
      if (err instanceof PlanRefused) {
        setError(err.why === 'closed'
          ? t('pathway.nowNext.closeAlreadyPassed', 'Voting has already closed, so its time cannot change.')
          : err.why === 'notLater'
            ? t('pathway.nowNext.closeNotLater', 'Pick a time after the current closing time.')
            : t('pathway.nowNext.closeNotChanged', 'The closing time was not changed. Try again.'));
      } else {
        const kind = errorKind(err);
        setError(kind === 'generic' || kind === 'refused' ? t('pathway.nowNext.closeNotChanged', 'The closing time was not changed. Try again.') : errorText(err, t));
      }
    } finally {
      setSaving(false);
    }
  };

  const title = t('pathway.nowNext.changeClose', 'Change the closing time');
  const footer = (
    <div className={styles.buttons}>
      <Button type="button" variant="primary" size="lg" loading={saving} disabled={!current || typeof moment !== 'string' || notLater || (farDays !== null && farFor !== moment)} onClick={() => void save()}>
        {t('pathway.nowNext.saveClose', 'Save the new time')}
      </Button>
    </div>
  );

  return (
    <Modal isOpen onClose={onClose} closeOnBackdrop={false} title={title} size="sm" footer={footer} closeLabel={t('common.close', 'Close')}>
      <div className={styles.sheet}>
        {current && <p className={styles.sheetNoteInk}>{msgText(t, tn, BOX.voteCloses(format.time(current)))}</p>}
        <DateChips
          legend={t('pathway.nowNext.newClose', 'New closing time')}
          chips={chips}
          value={pick}
          // "Pick a date" starts from a day later. While it is picked, an empty value is a date half typed: left alone.
          onChange={(v) => { setPick(v.kind === 'pick' && !v.text && current && pick.kind !== 'pick' ? { kind: 'pick', text: localText(new Date(currentMs + DAY_MS).toISOString(), true) } : v); setError(null); }}
          pickLabel={t('pathway.nowNext.pickDateTime', 'Pick a date and time')}
          fieldLabel={t('pathway.nowNext.dateTimeField', 'Date and time, in your time zone')}
          withTime
          min={current ?? undefined}
          preview={typeof moment === 'string' && !notLater ? msgText(t, tn, BOX.voteCloses(format.time(moment))) : null}
          help={t('pathway.nowNext.closeHelp', 'Everyone sees the change and who made it. The closing time can only move later.')}
          error={error ?? (notLater ? t('pathway.nowNext.closeNotLater', 'Pick a time after the current closing time.') : null)}
          disabled={saving}
        />
        {farDays !== null && typeof moment === 'string' && (
          <FarCloseCheck days={farDays} date={format.time(moment)} checked={farFor === moment} onChange={(on) => setFarFor(on ? moment : null)} disabled={saving} />
        )}
      </div>
    </Modal>
  );
}

/** Shown only while open. */
export default function CloseTimeSheet({ open, ...rest }: CloseTimeSheetProps) {
  return open ? <Body {...rest} /> : null;
}
