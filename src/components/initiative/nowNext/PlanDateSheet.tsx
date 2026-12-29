// "Plan a date" / "Change the date" (PLAN.md 5.2 W1-B): the day a mover plans
// to move Causes or Solutions on. Everyone sees it in the box; nothing moves
// on by itself. Written through the plan seam (services/contracts/issuePlan).
import { useMemo, useState } from 'react';
import { useI18n } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { saveStagePlan } from '../../../services/contracts/issuePlan';
import { errorKind, errorText } from '../../../services/errorText';
import { makeStagePlan } from '../../../services/pathway/plan';
import { nextStep } from '../../../services/pathway/moveEffects';
import { Button, Modal } from '../../shared';
import DateChips from './DateChips';
import { defaultPlanChip, localText, pickedMoment, planChips, type DatePick } from './dates';
import type { NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';

export interface PlanDateSheetProps {
  open: boolean;
  onClose: () => void;
  state: NowNextState;
}

function Body({ onClose, state }: Omit<PlanDateSheetProps, 'open'>) {
  const { t } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const { stage, format } = state;
  const current = state.input?.plannedUntil ?? null;
  const [openedAt] = useState(() => Date.now());
  const chips = useMemo(() => planChips(openedAt, t), [openedAt, t]);
  const [pick, setPick] = useState<DatePick>(() =>
    current ? { kind: 'pick', text: localText(current, false) } : { kind: 'chip', id: defaultPlanChip(stage) },
  );
  const [saving, setSaving] = useState<'save' | 'remove' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const moment = pickedMoment(pick, chips, false);
  const tooEarly = typeof moment === 'string' && Date.parse(moment) <= openedAt;
  const next = nextStep(stage);
  const title = current ? t('pathway.nowNext.changeDate', 'Change the date') : t('pathway.nowNext.planDate', 'Plan a date');

  const save = async (until: string | null) => {
    if (!serverUrl || !publicKey || saving) return;
    setSaving(until ? 'save' : 'remove');
    setError(null);
    try {
      await saveStagePlan(serverUrl, publicKey, state.issueId, makeStagePlan(stage, until));
      await state.snapshot.refresh();
      onClose();
    } catch (err) {
      const kind = errorKind(err);
      setError(kind === 'generic' || kind === 'refused'
        ? t('pathway.nowNext.dateNotSaved', 'The date was not saved. Try again.')
        : errorText(err, t));
    } finally {
      setSaving(null);
    }
  };

  const footer = (
    <div className={styles.buttons}>
      <Button
        type="button"
        variant="primary"
        size="lg"
        loading={saving === 'save'}
        disabled={typeof moment !== 'string' || tooEarly || saving === 'remove'}
        onClick={() => typeof moment === 'string' && void save(moment)}
      >
        {t('pathway.nowNext.saveDate', 'Save the date')}
      </Button>
      {current && (
        <Button type="button" variant="ghost" size="lg" loading={saving === 'remove'} disabled={saving === 'save'} onClick={() => void save(null)}>
          {t('pathway.nowNext.removeDate', 'Take the date away')}
        </Button>
      )}
    </div>
  );

  return (
    <Modal isOpen onClose={onClose} closeOnBackdrop={false} title={title} size="sm" footer={footer} closeLabel={t('common.close', 'Close')}>
      <div className={styles.sheet}>
        <DateChips
          legend={next ? t('pathway.nowNext.planLegend', 'When do you plan to move it to {next}?', { next: format.stage(next) }) : title}
          chips={chips}
          value={pick}
          onChange={(v) => { setPick(v); setError(null); }}
          pickLabel={t('pathway.nowNext.pickDate', 'Pick a date')}
          fieldLabel={t('pathway.nowNext.dateField', 'Date')}
          withTime={false}
          min={new Date(openedAt).toISOString()}
          preview={typeof moment === 'string' && !tooEarly ? t('pathway.nowNext.plannedFor', 'Planned for {date}.', { date: format.day(moment) }) : null}
          help={t('pathway.nowNext.planHelp', 'Everyone sees the date. It is a plan: nothing moves on by itself.')}
          error={error ?? (tooEarly ? t('pathway.nowNext.dateInPast', 'Pick a day after today.') : null)}
        />
      </div>
    </Modal>
  );
}

/** Shown only while open, so each opening starts from now. */
export default function PlanDateSheet({ open, ...rest }: PlanDateSheetProps) {
  return open ? <Body {...rest} /> : null;
}
