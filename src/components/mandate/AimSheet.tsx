import React from 'react';
import { Button, DiscardDraftDialog, Modal } from '../shared';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { usePledgeForm } from '../../hooks/usePledgeForm';
import { AIM_MAX, newAim, type Aim } from '../../services/pathway/resultDates';
import { saveIssueProperty } from '../../services/contracts/pledges';
import { coded } from '../../services/errorText';
import { Field } from './PledgeFields';
import styles from './result.module.scss';

interface AimSheetProps {
  issueId: string;
  /** The aim as it stands; '' when there is none. */
  current: string;
  /** The same as it was saved; null when there is none, or it came from the old panel. */
  before: Aim | null;
  onClose: () => void;
  /** Reads the result again, also after a save that is not known to have worked. */
  onSaved: () => void;
}

/** "Set the aim", for the starter and the co-authors. The aim before it stays on the page as "was". Mounted while open. */
const AimSheet: React.FC<AimSheetProps> = ({ issueId, current, before, onClose, onSaved }) => {
  const { t } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const form = usePledgeForm<{ aim: string }>({
    issueId,
    form: 'aim',
    empty: { aim: current },
    typed: (v) => v.aim.trim() !== '' && v.aim.trim() !== current,
    check: ({ aim }) => {
      const made = newAim(aim, publicKey ?? '', before);
      return made.ok ? { ok: true, value: aim } : { ok: false, why: { text: made.why === 'long' ? 'long' : 'missing' } };
    },
    order: ['text'],
    send: async (value) => {
      if (!serverUrl || !publicKey) throw coded('Not signed in', 'signed-out');
      const made = newAim(value, publicKey, before);
      if (!made.ok) return;
      try {
        await saveIssueProperty(serverUrl, publicKey, issueId, made.key, made.value);
      } finally {
        onSaved();
      }
    },
    onClose,
    sent: t('council.r.aim.saved', 'The aim is saved.'),
    failed: (detail) => t('council.r.aim.failed', 'We could not confirm that the aim was saved. What you wrote is still here. {detail}', { detail }),
  });
  const { value, set, wrong } = form;
  // The same words again would only put another name and date on the aim.
  const save = value.aim.trim() !== '' && value.aim.trim() === current ? form.close : form.submit;

  return (
    <>
      <Modal
        isOpen
        onClose={form.close}
        closeOnBackdrop={false}
        title={current ? t('council.r.count.changeAim', 'Change the aim') : t('council.r.count.setAim', 'Set the aim')}
        closeLabel={t('common.close', 'Close')}
      >
        <div className={styles.form}>
          <Field
            form={form}
            field="text"
            label={t('council.r.aim.field', 'Aim')}
            hint={t('council.r.aim.hint', 'For example: 10 of 14 schools by June 2028')}
            error={wrong.text && (wrong.text === 'long'
              ? t('council.r.form.errLong', 'Make it shorter: at most {max} characters.', { max: AIM_MAX })
              : t('council.r.aim.empty', 'Write the aim first.'))}
          >
            {(control) => <textarea {...control} className={styles.input} rows={2} value={value.aim} onChange={(e) => set({ aim: e.target.value })} />}
          </Field>
          <p className={styles.note}>{t('council.r.aim.who', 'Everyone who can read this result sees who set the aim, when, and what it was before.')}</p>
          {form.failure && <p className={styles.error} role="alert">{form.failure}</p>}
          <Button fullWidth loading={form.sending} onClick={save}>{t('council.r.aim.save', 'Save the aim')}</Button>
        </div>
      </Modal>
      <DiscardDraftDialog {...form.discardDialog} />
    </>
  );
};

export default AimSheet;
