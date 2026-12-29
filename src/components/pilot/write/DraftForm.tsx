import React, { useEffect, useId, useRef, useState } from 'react';
import { Banner, Button, useToast } from '../../shared';
import { addDraft, listDrafts, reviseDraft, rules, type Draft, type DraftText } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useI18n } from '../../../i18n';
import { Field, Section, errorCode, errorText, isUnsure, whenText } from '../shared';
import { removesCosignatures } from './carry';
import { lookAgain } from './lookAgain';
import { forgetKept, readKept, sameText, savedTwin, useKeptName, useKeptText, useMe, type KeptText } from './writing';
import styles from './write.module.scss';

interface DraftFormProps {
  /** The current version when revising; null for a new draft. */
  draft: Draft | null;
  /** The drafts as this page read them. */
  drafts: Draft[];
  onSaved: (id: number) => void;
  onCancel: () => void;
}

/** Write a draft, or a new version of one's own. The text stays on this device until it is saved. */
const DraftForm: React.FC<DraftFormProps> = ({ draft, drafts, onSaved, onCancel }) => {
  const { t, tn, locale } = useI18n();
  const toast = useToast();
  const { ref: address, round: { settings } } = useRound();
  const me = useMe();
  const name = useKeptName(draft ? `draft-${draft.rootId}` : 'new');
  const twin = (words: DraftText) => (draft ? undefined : savedTwin(drafts, me, words));
  const start = { title: draft?.title ?? '', body: draft?.body ?? '', base: draft?.id ?? 0 };
  // Whether this page opened with text from an earlier visit.
  const [restored, setRestored] = useState(() => {
    const kept = readKept(name);
    if (!kept || sameText(kept, start)) return false;
    if (!twin(kept)) return true;
    // It is saved already: forgotten before the form reads it below, so that the page starts empty.
    forgetKept(name);
    return false;
  });
  // The text put away by "Start with an empty page", so that one tap never loses it.
  const [putAway, setPutAway] = useState<KeptText | null>(null);
  const { text, change, reset, canKeep } = useKeptText(name, start);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<unknown>();
  const titleId = useId();
  const bodyId = useId();
  const lost = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  const problem = rules.draftProblem(text, settings);
  const unchanged = !!draft && sameText(text, draft);
  const titleError = problem === 'title-too-long'
    ? t('pilot.write.form.titleLong', 'A title can have up to {limit} characters. This one has {n}.', { limit: rules.TITLE_LIMIT, n: rules.cleanDraftText(text).title.length })
    : tried && problem === 'no-title' ? t('pilot.write.form.noTitle', 'Give your draft a title.') : null;
  let bodyError: string | null = null;
  if (tried && (problem === 'no-body' || (problem === 'no-title' && !text.body.trim()))) bodyError = t('pilot.write.form.noBody', 'Write the text of your draft.');
  else if (tried && problem === 'too-long') bodyError = t('pilot.write.form.tooLong', 'Shorten the text, then save again.');
  else if (tried && unchanged) bodyError = t('pilot.write.form.unchanged', 'You have not changed anything yet.');

  /** After an answer that got lost: the draft may be saved all the same, and saving again would make a second one. Throws when it cannot look. */
  const savedAnyway = async (): Promise<number | null> => {
    const known = new Set(drafts.map((d) => d.id));
    const now = await listDrafts(address);
    return now.find((d) => !known.has(d.id) && rules.sameAgent(d.author, me) && sameText(d, text))?.id ?? null;
  };

  const save = async () => {
    setTried(true);
    if (problem || unchanged) {
      document.getElementById(problem === 'no-title' || problem === 'title-too-long' ? titleId : bodyId)?.focus();
      return;
    }
    setSaving(true);
    setFailed(undefined);
    // The same text once more after a lost answer: it may have arrived since. Not sent while nobody can tell.
    let id: number | null = twin(text)?.id ?? null;
    if (id === null && lost.current) {
      try {
        id = await savedAnyway();
      } catch (error) {
        console.error('[Pilot] could not look for a draft whose answer got lost', error);
        setFailed('pilot/no-answer: the drafts could not be read');
        setSaving(false);
        return;
      }
    }
    try {
      id ??= draft ? await reviseDraft(address, draft.id, text) : await addDraft(address, text);
    } catch (error) {
      console.error('[Pilot] could not save a draft', error);
      id = null;
      const look = async () => (id = await savedAnyway().catch(() => null)) !== null;
      // Only a lost answer is worth the seconds that several looks take.
      if (isUnsure(error)) {
        lost.current = true;
        await lookAgain(look);
      } else if (['failed', 'unreachable'].includes(errorCode(error) ?? 'failed')) await look();
      if (id === null) {
        setFailed(error);
        setSaving(false);
        return;
      }
    }
    forgetKept(name);
    toast.show({ message: draft ? t('pilot.write.form.savedRevision', 'Your new version is saved') : t('pilot.write.form.saved', 'Your draft is saved'), tone: 'success' });
    // The person may have gone to another page while it was saving.
    if (here.current) onSaved(id);
  };

  // The banner's button goes with its banner, so focus moves on to the form.
  const toTitle = () => document.getElementById(titleId)?.focus();

  const cosigners = draft ? rules.cosignersBesidesAuthor(draft) : 0;

  return (
    <Section title={draft ? t('pilot.write.form.reviseTitle', 'Revise your draft') : t('pilot.write.form.newTitle', 'Write a draft')}>
      <div className={styles.advice}>
        <p className={styles.strong}>{t('pilot.write.form.adviceTitle', 'A good draft resolution says two things')}</p>
        <ul>
          <li>{t('pilot.write.form.adviceNote', 'What we note: the facts that make this matter now.')}</li>
          <li>{t('pilot.write.form.adviceCall', 'What we call for: who should do what, in a few numbered points.')}</li>
        </ul>
      </div>

      {restored && (
        <Banner tone="info">
          <p>{t('pilot.write.form.restored', 'This is the text you were writing on this device. It is not saved to the round yet.')}</p>
          <Button
            variant="secondary"
            className={styles.bannerButton}
            onClick={() => { setPutAway(text); reset(start); setRestored(false); setTried(false); toTitle(); }}
          >
            {draft ? t('pilot.write.form.fromSaved', 'Go back to the saved draft') : t('pilot.write.form.startOver', 'Start with an empty page')}
          </Button>
        </Banner>
      )}
      {putAway && (
        <Banner tone="info">
          <p>{t('pilot.write.form.putAway', 'Your earlier text is gone from this page.')}</p>
          <Button variant="secondary" className={styles.bannerButton} onClick={() => { change(putAway); setPutAway(null); setRestored(true); toTitle(); }}>
            {t('pilot.write.form.bringBack', 'Bring it back')}
          </Button>
        </Banner>
      )}
      {draft && text.base !== draft.id && (
        <Banner tone="warning">
          {t('pilot.write.form.moved', 'You saved a newer version after you began this text. If you save now, this text takes its place.')}
        </Banner>
      )}

      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field
          id={titleId}
          label={t('pilot.write.form.title', 'Title')}
          hint={t('pilot.write.form.titleHint', 'One line that people will remember.')}
          value={text.title}
          onChange={(title) => change({ ...text, title })}
          error={titleError}
          required
          disabled={saving}
          autoComplete="off"
        />
        <Field
          id={bodyId}
          label={t('pilot.write.form.body', 'Text')}
          hint={t('pilot.write.form.bodyHint', 'The counter includes the title.')}
          value={text.body}
          onChange={(body) => change({ ...text, body })}
          error={bodyError}
          required
          limit={settings.textLimit}
          count={rules.joinDraftText(text).length}
          multiline
          rows={14}
          disabled={saving}
        />
        <p className={styles.meta}>
          {t('pilot.write.form.readers', 'Every member of the round can read a saved draft, and a draft that reaches the ballot is published with the result.')}
        </p>
        <p className={styles.meta}>
          {canKeep
            ? t('pilot.write.form.kept', 'What you type stays on this device until you save it.')
            : t('pilot.write.form.notKept', 'This browser cannot keep your text while you type. Save it before you leave this page.')}
        </p>
        {draft && (
          <Banner tone="warning">
            {cosigners === 0
              ? t('pilot.write.form.carryNone', 'Co-signatures do not carry over to a new version. Nobody has co-signed this one yet.')
              : removesCosignatures(tn, cosigners, whenText(settings.joinBy, locale))}
          </Banner>
        )}
        {failed !== undefined && (
          <Banner tone="error" title={isUnsure(failed) ? undefined : t('pilot.write.form.failed', 'Your draft was not saved')}>
            {errorText(t, failed)} {t('pilot.write.keptHere', 'Your text is still here.')}
          </Banner>
        )}
        <div className={styles.actions}>
          <Button type="submit" size="lg" loading={saving}>
            {saving ? t('pilot.write.form.saving', 'Saving…') : draft ? t('pilot.write.form.saveRevision', 'Save new version') : t('pilot.write.form.save', 'Save draft')}
          </Button>
          <Button variant="ghost" size="lg" disabled={saving} onClick={onCancel}>{t('pilot.write.cancel', 'Cancel')}</Button>
        </div>
        <p className={styles.meta} role="status">{saving && t('pilot.write.form.wait', 'This can take a few seconds. Please keep this page open.')}</p>
      </form>
    </Section>
  );
};

export default DraftForm;
