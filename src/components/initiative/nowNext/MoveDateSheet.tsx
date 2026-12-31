// "Move a date later" (area P, PLAN.md "Dates: one source"): on a short issue
// the date of the step it is at, later only. The dates after it move by the
// same time, and the sheet says to when before anything is saved. Written
// through the timetable seam (services/contracts/timetable), which reads the
// issue again just before and has the last word.
import { useId, useState } from 'react';
import { useI18n } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { TimetableRefused, saveMovedDate } from '../../../services/contracts/timetable';
import { errorKind, errorText } from '../../../services/errorText';
import { moveDate, type Timetable } from '../../../services/pathway/shortPath';
import { Button, Modal } from '../../shared';
import { localText, pickedMoment } from './dates';
import type { NowNextState } from './useProgressInput';
import styles from './nowNext.module.scss';

export interface MoveDateSheetProps {
  open: boolean;
  onClose: () => void;
  state: NowNextState;
}

function Body({ onClose, state, short }: Omit<MoveDateSheetProps, 'open'> & { short: Timetable }) {
  const { t } = useI18n();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const { format } = state;
  // The step the sheet was opened at: if the issue moves on meanwhile, the save says so.
  const [which] = useState<'agreeBy' | 'solutionsUntil'>(() => (state.stage === 'problem' ? 'agreeBy' : 'solutionsUntil'));
  const [openedAt] = useState(() => Date.now());
  const legendId = useId();
  const fieldId = useId();
  const noteId = useId();

  const stored = short[which];
  // Later than the date as it stands, and later than now when that has passed.
  const after = Math.max(Date.parse(stored), openedAt, Date.parse(state.input?.now ?? '') || 0);
  const afterIso = new Date(after).toISOString();
  const [text, setText] = useState(() => localText(afterIso, true));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const moment = pickedMoment({ kind: 'pick', text }, [], true);
  const later = typeof moment === 'string' && Date.parse(moment) > after;
  const moved = later ? moveDate(short, which, moment) : null;
  const tooEarly = t('council.p.date.tooEarly', 'Pick a time after {date}.', { date: format.time(afterIso) });
  const problem = error ?? (touched && typeof moment === 'string' && !later ? tooEarly : null);

  const save = async () => {
    if (!serverUrl || !publicKey || saving || typeof moment !== 'string') return;
    setSaving(true);
    setError(null);
    try {
      await saveMovedDate(serverUrl, publicKey, state.issueId, which, moment);
      await state.snapshot.refresh();
      onClose();
    } catch (err) {
      const unsaved = t('council.p.date.unsaved', 'The date was not saved. Try again.');
      if (err instanceof TimetableRefused) {
        // Another author changed it first: read it, so the sheet shows the date as it is now.
        await state.snapshot.refresh();
        if (err.why === 'earlier') {
          setTouched(true);
          setError(null);
        } else {
          setError(err.why === 'none' ? unsaved : t('council.p.date.closed', 'This date can no longer change: the issue has moved on.'));
        }
      } else {
        const kind = errorKind(err);
        setError(kind === 'generic' || kind === 'refused' ? unsaved : errorText(err, t));
      }
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <div className={styles.buttons}>
      <Button type="button" variant="primary" size="lg" loading={saving} disabled={!later} onClick={() => void save()}>
        {t('council.p.date.save', 'Save the date')}
      </Button>
    </div>
  );

  return (
    <Modal
      isOpen
      onClose={onClose}
      closeOnBackdrop={false}
      title={t('council.p.date.tool', 'Move a date later')}
      size="sm"
      footer={footer}
      closeLabel={t('common.close', 'Close')}
    >
      <div className={styles.sheet}>
        <div className={styles.section} role="group" aria-labelledby={legendId}>
          <h3 id={legendId} className={styles.sectionHeading}>
            {which === 'agreeBy' ? t('council.p.date.agreeLegend', 'Agree by') : t('council.p.date.voteLegend', 'Start the vote from')}
          </h3>
          <p className={styles.sheetNoteInk}>{t('council.p.date.now', 'Now: {date}.', { date: format.time(stored) })}</p>
          <label className={styles.fieldLabel} htmlFor={fieldId}>{t('council.p.date.pick', 'New date and time')}</label>
          <input
            id={fieldId}
            className={styles.field}
            type="datetime-local"
            value={text}
            min={localText(afterIso, true)}
            disabled={saving}
            onChange={(e) => { setText(e.target.value); setTouched(true); setError(null); }}
            aria-describedby={noteId}
            aria-invalid={problem ? true : undefined}
          />
          <div id={noteId}>
            {moved && (
              <p className={styles.sheetNoteInk}>
                {which === 'agreeBy'
                  ? t('council.p.date.after', 'Then: vote from {b}, vote closes {c}.', { b: format.time(moved.solutionsUntil), c: format.time(moved.voteUntil) })
                  : t('council.p.date.afterVote', 'Then: vote closes {c}.', { c: format.time(moved.voteUntil) })}
              </p>
            )}
            <p className={styles.sheetNote}>
              {t('council.p.date.help', 'A date can move later, never earlier. The dates after it move by the same time. Everyone sees them.')}
            </p>
            {problem && <p className={styles.errorNote} role="alert">{problem}</p>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** Shown only while open, and only for an issue with a timetable. */
export default function MoveDateSheet({ open, ...rest }: MoveDateSheetProps) {
  const { short } = rest.state;
  return open && short ? <Body {...rest} short={short} /> : null;
}
