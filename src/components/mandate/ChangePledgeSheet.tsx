import React from 'react';
import { useI18n } from '../../i18n';
import { usePledgeForm } from '../../hooks/usePledgeForm';
import { PLEDGE_MAX, dayWords, newChange, pledgeForms, type ChangeKind, type Pledge, type PledgeField } from '../../services/pathway/pledges';
import { Choices, Field, PledgeFormSheet, WhoSees } from './PledgeFields';
import { FIELD_DAY_MAX, dayAfter } from './pledgeDays';
import styles from './pledges.module.scss';

export interface ChangePledgeSheetProps {
  onClose: () => void;
  issueId: string;
  /** One of the reader's own, still standing. */
  pledge: Pledge;
  now: number;
  membersOnly: boolean | null;
  onSend: (value: string) => Promise<void>;
}

/** Each choice keeps its own answer, so looking at another choice loses nothing. */
interface ChangeDraft { kind: ChangeKind; date: string; until: string; why: string }

const ORDER: readonly PledgeField[] = ['to', 'why'];
const EMPTY: ChangeDraft = { kind: 'date', date: '', until: '', why: '' };

/** "Change your pledge": move its date, pause it or end it. Mounted while it is open. */
const ChangePledgeSheet: React.FC<ChangePledgeSheetProps> = ({ onClose, issueId, pledge, now, membersOnly, onSend }) => {
  const { t, locale } = useI18n();
  const form = usePledgeForm<ChangeDraft>({
    issueId,
    form: pledgeForms.change(pledge.id),
    empty: EMPTY,
    typed: (v) => [v.date, v.until, v.why].some((s) => s.trim() !== ''),
    check: (v, today) => newChange({ kind: v.kind, to: v.kind === 'date' ? v.date : v.until, why: v.kind === 'end' ? v.why : '' }, pledge, today),
    order: ORDER,
    send: onSend,
    onClose,
    sent: t('council.r.change.saved', 'The change is on the page.'),
    failed: (detail) => t('council.r.change.failed', 'We could not confirm that the change was saved. Check the pledge before you try again. {detail}', { detail }),
  });
  const { value, set, wrong } = form;
  // Ended from another tab or device while this was open.
  const ended = pledge.state === 'ended';
  const dayError = wrong.to && (wrong.to === 'same'
    ? t('council.r.change.errSame', 'Pick another date than the one it has.')
    : t('council.r.form.errBy', 'Pick a day after today.'));
  const days = { type: 'date' as const, className: styles.input, min: dayAfter(form.today), max: FIELD_DAY_MAX };

  return (
    <PledgeFormSheet
      form={form}
      title={t('council.r.change.title', 'Change your pledge')}
      sendLabel={value.kind === 'end' ? t('council.r.change.saveEnd', 'End the pledge') : t('council.r.change.save', 'Save the change')}
      closed={ended}
    >
      <div className={styles.notes}>
        <p className={styles.words}>{pledge.text}</p>
        <p className={styles.note}>
          {pledge.pausedUntil
            ? t('council.r.pledge.pausedUntil', 'Paused until {date}', { date: dayWords(pledge.pausedUntil, locale, now) })
            : t('council.r.pledge.by', 'By {date}', { date: dayWords(pledge.by, locale, now) })}
        </p>
      </div>
      <Choices<ChangeKind>
        form={form}
        // It always has an answer, so it never carries an error of its own.
        field="part"
        legend={t('council.r.change.what', 'What do you want to change?')}
        options={[
          { value: 'date', label: t('council.r.change.date', 'Move the date'), note: t('council.r.change.dateNote', 'Everyone sees the old and the new date.') },
          { value: 'pause', label: t('council.r.change.pause', 'Pause it'), note: t('council.r.change.pauseNote', 'No update is due until the day you pick.') },
          { value: 'end', label: t('council.r.change.end', 'End it'), note: t('council.r.change.endNote', 'It stays on the page as ended, with your reason. This cannot be undone.') },
        ]}
        value={value.kind}
        onChange={(kind) => set({ kind })}
      />
      {value.kind === 'date' && (
        <Field form={form} field="to" label={t('council.r.change.newDate', 'New date')} error={dayError}>
          {(control) => <input {...control} {...days} value={value.date} onChange={(e) => set({ date: e.target.value })} />}
        </Field>
      )}
      {value.kind === 'pause' && (
        <Field form={form} field="to" label={t('council.r.change.until', 'Pause until')} error={dayError}>
          {(control) => <input {...control} {...days} value={value.until} onChange={(e) => set({ until: e.target.value })} />}
        </Field>
      )}
      {value.kind === 'end' && (
        <Field
          form={form}
          field="why"
          label={t('council.r.change.why', 'Why? (optional)')}
          error={wrong.why && t('council.r.form.errLong', 'Make it shorter: at most {max} characters.', { max: PLEDGE_MAX.why })}
        >
          {(control) => <textarea {...control} className={styles.textarea} rows={2} value={value.why} onChange={(e) => set({ why: e.target.value })} />}
        </Field>
      )}
      <div className={styles.notes}>
        <WhoSees membersOnly={membersOnly} />
        {ended && <p className={styles.error} role="alert">{t('council.r.update.ended', 'This pledge has ended. Nothing can be added to it.')}</p>}
      </div>
    </PledgeFormSheet>
  );
};

export default ChangePledgeSheet;
