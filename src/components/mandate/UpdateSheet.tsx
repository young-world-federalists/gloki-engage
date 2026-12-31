import React from 'react';
import { useI18n } from '../../i18n';
import { usePledgeForm } from '../../hooks/usePledgeForm';
import { PLEDGE_MAX, newUpdate, pledgeForms, type Pledge, type PledgeField, type UpdateForm, type UpdateStatus } from '../../services/pathway/pledges';
import { Choices, Field, PledgeFormSheet, WhoSees } from './PledgeFields';
import styles from './pledges.module.scss';

export interface UpdateSheetProps {
  onClose: () => void;
  issueId: string;
  pledge: Pledge;
  /** The pledger, as the page names them, for inside a sentence. */
  name: string;
  /** The starter or a co-author writes down an update the pledger gave them. */
  forOther: boolean;
  /** What the result counts; '' when it names nothing. */
  what: string;
  membersOnly: boolean | null;
  onSend: (value: string) => Promise<void>;
}

const ORDER: readonly PledgeField[] = ['status', 'text', 'count', 'link'];
const EMPTY: UpdateForm = { status: null, text: '', count: '', link: '' };

/** "Give an update", or "Log an update for {name}". Mounted while it is open. */
const UpdateSheet: React.FC<UpdateSheetProps> = ({ onClose, issueId, pledge, name, forOther, what, membersOnly, onSend }) => {
  const { t } = useI18n();
  const form = usePledgeForm<UpdateForm>({
    issueId,
    form: pledgeForms.update(pledge.id),
    empty: EMPTY,
    typed: (v) => [v.text, v.count, v.link].some((s) => s.trim() !== ''),
    check: (v) => newUpdate(v, forOther),
    order: ORDER,
    send: onSend,
    onClose,
    sent: t('council.r.updateForm.sent', 'The update is on the page.'),
    failed: (detail) => t('council.r.updateForm.failed', 'We could not confirm that the update was sent. What you wrote is still here. Check the pledge before you try again. {detail}', { detail }),
  });
  const { value, set, wrong } = form;
  // The pledger ended it while this was open: nothing after the end counts.
  const ended = pledge.state === 'ended';
  const long = (max: number) => t('council.r.form.errLong', 'Make it shorter: at most {max} characters.', { max });
  const statuses: { value: UpdateStatus; label: string; note?: string }[] = [
    { value: 'done', label: t('council.r.update.status.done', 'Done'), note: forOther
      ? t('council.r.updateForm.doneNoteLog', 'The page says you reported it done. The pledge stays open until they give an update themselves.')
      : t('council.r.updateForm.doneNote', 'Done closes the pledge.') },
    { value: 'underway', label: t('council.r.update.status.underway', 'Under way') },
    { value: 'stuck', label: t('council.r.update.status.stuck', 'Stuck') },
    { value: 'notstarted', label: t('council.r.update.status.notstarted', 'Not started') },
  ];

  return (
    <PledgeFormSheet
      form={form}
      title={forOther ? t('council.r.updateForm.logTitle', 'Log an update for {name}', { name }) : t('council.r.updateForm.title', 'Give an update')}
      sendLabel={t('council.r.updateForm.send', 'Send the update')}
      closed={ended}
    >
      <p className={styles.words}>{pledge.text}</p>
      {forOther && (
        <p className={styles.note}>
          {t('council.r.updateForm.logNote', 'Only for an update {name} gave you, for example at a meeting. The page says that you logged it.', { name })}
        </p>
      )}
      <Choices
        form={form}
        field="status"
        legend={t('council.r.updateForm.status', 'Where is it?')}
        options={statuses}
        value={value.status}
        onChange={(status) => set({ status })}
        error={wrong.status && t('council.r.updateForm.errStatus', 'Choose where it is.')}
      />
      <Field
        form={form}
        field="text"
        label={t('council.r.updateForm.text', 'What happened? One or two sentences')}
        error={wrong.text && (wrong.text === 'long' ? long(PLEDGE_MAX.update) : t('council.r.updateForm.errText', 'Say what happened.'))}
      >
        {(control) => <textarea {...control} className={styles.textarea} rows={3} value={value.text} onChange={(e) => set({ text: e.target.value })} />}
      </Field>
      <Field
        form={form}
        field="count"
        label={what ? t('council.r.updateForm.countFor', 'A count for “{what}” (optional)', { what }) : t('council.r.updateForm.count', 'A count (optional)')}
        hint={t('council.r.updateForm.countHint', 'For example: 1 of our 2 schools. Say whether it is your part or the whole. It shows as self-reported.')}
        error={wrong.count && long(PLEDGE_MAX.count)}
      >
        {(control) => <input {...control} type="text" className={styles.input} value={value.count} onChange={(e) => set({ count: e.target.value })} />}
      </Field>
      <Field
        form={form}
        field="link"
        label={t('council.r.updateForm.link', 'A link (optional)')}
        hint={t('council.r.updateForm.linkHint', 'A photo, an article or a document')}
        error={wrong.link && (wrong.link === 'long' ? long(PLEDGE_MAX.link) : t('council.r.updateForm.errLink', 'Use a full address that starts with https://'))}
      >
        {(control) => (
          <input
            {...control}
            type="text"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className={styles.input}
            value={value.link}
            onChange={(e) => set({ link: e.target.value })}
          />
        )}
      </Field>
      <div className={styles.notes}>
        <WhoSees membersOnly={membersOnly} />
        {ended && <p className={styles.error} role="alert">{t('council.r.update.ended', 'This pledge has ended. Nothing can be added to it.')}</p>}
      </div>
    </PledgeFormSheet>
  );
};

export default UpdateSheet;
