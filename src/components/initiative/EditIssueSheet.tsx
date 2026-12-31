import React, { useState } from 'react';
import { Button, DiscardDraftDialog, Modal } from '../shared';
import ProblemFields from './ProblemFields';
import { useI18n } from '../../i18n';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { setInitiativeText } from '../../store/slices/communitiesSlice';
import { useDraft } from '../../hooks/useDraft';
import { readIssueDetails, useIssueDetails } from '../../hooks/useIssueDetails';
import { useIssueEditable } from '../../hooks/useIssueEditable';
import { useIssueSnapshot } from '../../hooks/useIssueSnapshot';
import { isDemoDataMode } from '../../services/dataMode';
import { pageStatus } from '../../services/liveSync';
import { errorText } from '../../services/errorText';
import { EditRefused, saveIssueText, type EditRefusal } from '../../services/contracts/issueText';
import {
  checkProblem,
  formFromText,
  sameProblem,
  type ProblemCheck,
  type ProblemFormValue,
} from '../../services/pathway/problemForm';
import { mergeProblem, takeFields, type ProblemField } from '../../services/pathway/problemMerge';
import { getCountryName } from '../../utils/countries';
import type { IssueDetails } from '../../types/pathway';
import styles from './EditIssueSheet.module.scss';

interface EditIssueSheetProps {
  /** Shown while true. Opened from the authors' sheet ("Edit the problem"). */
  open: boolean;
  /** Closes it; focus goes back to the button that opened it. */
  onClose: () => void;
  issueId: string;
}

/**
 * "Edit the problem" (PLAN.md 5.2 W1-F): the start form with the issue's
 * words, for its author and co-authors at the Problem step, until someone
 * other than an author has answered it. The rule is checked again right
 * before the write. What is typed is kept through a close, Escape or a reload
 * (useDraft); the backdrop never closes it.
 */
const EditIssueSheet: React.FC<EditIssueSheetProps> = ({ open, onClose, issueId }) =>
  open ? <EditIssueForm onClose={onClose} issueId={issueId} /> : null;

/** What is kept while editing: the form, and the issue's text it was started from. */
interface EditDraft {
  form: ProblemFormValue;
  base: ProblemFormValue;
}

const EditIssueForm: React.FC<{ onClose: () => void; issueId: string }> = ({ onClose, issueId }) => {
  const { t, locale } = useI18n();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const details = useIssueDetails(issueId);
  const editable = useIssueEditable(issueId);
  const snapshot = useIssueSnapshot(issueId);
  // Null until something is typed: an untouched form is the issue's own words, and closes without asking.
  const draft = useDraft<EditDraft | null>(issueId, 'editProblemFrom', null);
  const [check, setCheck] = useState<ProblemCheck | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState<EditRefusal | null>(null);
  // Fields the person changed and someone else changed too, since the edit was started: nothing was sent.
  const [clashes, setClashes] = useState<ProblemField[]>([]);

  const original = details ? formOf(details) : null;
  const form = draft.value?.form ?? original;
  const base = draft.value?.base ?? original;
  const unchanged = !form || !base || sameProblem(form, base);
  const why = refused ?? (editable.loaded ? editable.why : null);
  const closed = why !== null || (editable.loaded && !editable.editable);

  const close = () => {
    if (saving) return;
    if (unchanged || closed) {
      draft.clear();
      onClose();
      return;
    }
    draft.requestClose(onClose);
  };

  const save = async () => {
    if (saving || !form || !base) return;
    setError(null);
    setClashes([]);
    const checked = checkProblem(form);
    setCheck(checked);
    setAttempt((n) => n + 1);
    if (!checked.value) return;
    if (sameProblem(form, base)) {
      draft.clear();
      onClose();
      return;
    }
    if (!serverUrl || !publicKey) {
      setError(t('common.notLoggedIn', 'Not logged in'));
      return;
    }
    setSaving(true);
    try {
      // A save writes every field. What someone else changed since this edit was started is read now and kept.
      const now = await readIssueDetails(serverUrl, publicKey, issueId);
      if (!now) throw new Error('The issue could not be read');
      const theirs = formOf(now);
      const merged = mergeProblem(base, form, theirs);
      const next = checkProblem(merged.form);
      if (merged.clashes.length > 0 || !next.value) {
        // From here on the edit is one of the text as it is now: saving again keeps the person's words.
        draft.setValue({ form: merged.form, base: theirs });
        setCheck(next);
        setClashes(merged.clashes);
        return;
      }
      await saveIssueText(serverUrl, publicKey, issueId, next.value);
      // The lists' copy too, or a feed shows the old title until it is read again.
      dispatch(setInitiativeText({ initiativeId: issueId, title: next.value.description, description: next.value.explanation }));
      draft.clear();
      // The demo layer sends no events: the page reads the issue again itself.
      if (isDemoDataMode()) void snapshot.refresh();
      pageStatus.say(t('pathway.problem.edited', 'Your changes to the problem are saved.'));
      onClose();
    } catch (err) {
      if (err instanceof EditRefused) setRefused(err.why);
      else {
        console.error('[EditIssueSheet] Save failed:', err);
        setError(t('pathway.problem.editFailed', 'We could not confirm that your changes were saved. What you wrote is still here. {detail}', { detail: errorText(err, t) }));
      }
    } finally {
      setSaving(false);
    }
  };

  const takeTheirs = () => {
    if (!form || !base) return;
    draft.setValue({ form: takeFields(form, base, clashes), base });
    setClashes([]);
  };

  // The clashing fields' words as they are on the issue now.
  const wordsNow = (field: ProblemField): { label: string; words: string } => {
    const now = base ?? form!;
    switch (field) {
      case 'title': return { label: t('initiative.form.titleLabel', "What's the problem?"), words: now.title };
      case 'text': return { label: t('initiative.form.descLabel', 'Why does this matter?'), words: now.text };
      case 'sources': return { label: t('pathway.problem.sourcesLabel', 'Sources (optional)'), words: now.sources.filter(Boolean).join('\n') };
      case 'countries': return { label: t('pathway.problem.countriesLabel', 'Countries affected (optional)'), words: now.countries.map((c) => getCountryName(c, locale)).join(', ') };
    }
  };

  let body: React.ReactNode;
  if (why === 'answered') {
    body = <p className={styles.note}>{t('pathway.problem.editClosedAnswered', 'Someone else has answered it, so its text can no longer change.')}</p>;
  } else if (why === 'stage') {
    body = <p className={styles.note}>{t('pathway.problem.editClosedStage', 'It has moved on from the Problem step, so its text can no longer change.')}</p>;
  } else if (why === 'notAuthor') {
    body = <p className={styles.note}>{t('pathway.problem.editNotAuthor', 'Only the people who can move this issue on can edit it.')}</p>;
  } else if (editable.loaded && !editable.editable) {
    body = <p className={styles.note}>{t('pathway.problem.editCheckFailed', 'We could not check whether it can still be edited. Close this and try again.')}</p>;
  } else if (!form || !editable.loaded) {
    body = <p className={styles.note} aria-busy="true">{t('common.loading', 'Loading…')}</p>;
  } else {
    body = (
      <>
        <p className={styles.note}>{t('pathway.problem.editRule', 'You can edit it until someone else answers it.')}</p>
        <ProblemFields value={form} onChange={(next) => draft.setValue({ form: next, base: base ?? next })} check={check} attempt={attempt} disabled={saving} />
        {clashes.length > 0 && (
          <div className={styles.changed} role="alert">
            <p className={styles.note}>
              {t('pathway.problem.editChanged', 'This was changed while you were writing, and nothing was saved. Save again to keep your words, or use the other words.')}
            </p>
            {clashes.map(wordsNow).map(({ label, words }) => (
              <div key={label}>
                <p className={styles.changedLabel}>{label}</p>
                <p className={styles.changedWords}>{words || t('pathway.problem.editNowEmpty', 'Nothing')}</p>
              </div>
            ))}
            <Button size="sm" variant="secondary" disabled={saving} onClick={takeTheirs}>
              {t('pathway.problem.editUseTheirs', 'Use the other words')}
            </Button>
          </div>
        )}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <Button size="lg" fullWidth className={styles.save} loading={saving} onClick={() => void save()}>
          {t('pathway.problem.saveEdit', 'Save the changes')}
        </Button>
      </>
    );
  }

  return (
    <>
      <Modal
        isOpen
        onClose={close}
        fullScreen
        size="lg"
        title={t('pathway.problem.editTitle', 'Edit the problem')}
        closeLabel={t('common.close', 'Close')}
      >
        <div className={styles.body}>{body}</div>
      </Modal>
      <DiscardDraftDialog {...draft.discardDialog} />
    </>
  );
};

function formOf(details: IssueDetails): ProblemFormValue {
  return formFromText({
    title: details.title,
    text: details.text,
    sources: details.sources.map((s) => s.url),
    countries: details.countries,
  });
}

export default EditIssueSheet;
