import React, { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import AppHeader from '../../AppHeader';
import { Banner, Button } from '../../shared';
import { useT } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { createRound, paths, rules, saveRoundSettings, type RoundRef } from '../../../services/pilot';
import { voteNow } from '../../../services/pathway/voteClock';
import { errorCode, Field, isUnsure, Section } from '../shared';
import { focusFirstProblem } from './focusProblem';
import SettingsFields from './SettingsFields';
import { emptyForm, formProblems, hasProblems, settingsFrom } from './settingsForm';
import { usePageTitle } from '../shared/usePageTitle';
import { organizerErrorText } from './words';
import styles from './organize.module.scss';

const QUESTION_LIMIT = 160;
const CONTEXT_LIMIT = 1000;

/** A round that was created and whose rules were not saved: kept, so that nobody creates it twice. */
interface Unfinished { ref: RoundRef; title: string; brief: string }

/** Kept per person: the next one to sign in on this browser never sees another's text. */
const unfinishedKey = (me: string, community: string) => `gloki.pilot.unfinishedRound.${me}.${community}`;

function storedUnfinished(me: string, community: string): Unfinished | null {
  try {
    // Until 29 December 2026 it was kept without saying whose it was, so nobody gets it.
    localStorage.removeItem(`gloki.pilot.unfinishedRound.${community}`);
    const found = JSON.parse(localStorage.getItem(unfinishedKey(me, community)) ?? 'null') as Partial<Unfinished> | null;
    return found?.ref?.round && found.ref.community === community ? { ref: found.ref, title: found.title ?? '', brief: found.brief ?? '' } : null;
  } catch {
    return null;
  }
}

function storeUnfinished(me: string, community: string, value: Unfinished | null): void {
  try {
    if (value) localStorage.setItem(unfinishedKey(me, community), JSON.stringify(value));
    else localStorage.removeItem(unfinishedKey(me, community));
  } catch {
    // A browser that keeps nothing: this visit still knows it.
  }
}

/** The organizer's form for a new round (route `/create-round/:communityId`, outside the round layout; real layer only). */
const CreateRoundPage: React.FC = () => {
  const { communityId = '' } = useParams<{ communityId: string }>();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  return <CreateRoundForm key={`${me} ${communityId}`} me={me} community={communityId} />;
};

const CreateRoundForm: React.FC<{ me: string; community: string }> = ({ me, community }) => {
  const t = useT();
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  usePageTitle(t('pilot.organize.create.title', 'Start a round'));
  const [unfinished, setUnfinished] = useState(() => storedUnfinished(me, community));
  // Someone who comes back to it sees it at the top, someone who just pressed the button beside the button.
  const [returning] = useState(!!unfinished);
  const [title, setTitle] = useState(unfinished?.title ?? '');
  const [brief, setBrief] = useState(unfinished?.brief ?? '');
  const [form, setForm] = useState(emptyForm);
  const [tried, setTried] = useState(false);
  const [now, setNow] = useState(voteNow);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const problems = tried ? formProblems(form, now) : {};
  const titleMissing = tried && !title.trim();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const at = voteNow();
    setNow(at);
    setTried(true);
    setError(null);
    const tooLong = title.length > QUESTION_LIMIT || brief.length > CONTEXT_LIMIT;
    if (!title.trim() || tooLong || hasProblems(formProblems(form, at))) {
      focusFirstProblem(formRef.current);
      return;
    }
    const settings = settingsFrom(form);
    const wrong = rules.settingsProblem(settings);
    if (wrong) {
      console.error('[Pilot] the new round’s settings cannot be used:', wrong);
      setError(organizerErrorText(t, 'pilot/bad-settings: '));
      return;
    }
    setSaving(true);
    try {
      let ref = unfinished?.ref;
      if (ref) await saveRoundSettings(ref, settings);
      else ref = await createRound({ community, title: title.trim(), brief: brief.trim(), settings });
      storeUnfinished(me, community, null);
      navigate(paths.roundPath(ref, 'organize'), { replace: true });
    } catch (err) {
      console.error('[Pilot] could not create the round', err);
      const created = errorCode(err) === 'round-unfinished' ? (err as { ref?: RoundRef }).ref : undefined;
      if (created) {
        const kept = { ref: created, title: title.trim(), brief: brief.trim() };
        storeUnfinished(me, community, kept);
        setUnfinished(kept);
      } else {
        // Loading the page again would lose what was typed and show nothing. Without `unfinished` no round stands
        // yet, because its rules come last; with it only the rules were sent, and they are the same sent twice.
        if (isUnsure(err) && unfinished) setError(t('pilot.organize.create.rulesNoAnswer', 'We did not get an answer, so we do not know if the rules are saved. Press “Save the rules” once more. Doing it twice changes nothing.'));
        else setError(isUnsure(err)
          ? t('pilot.organize.create.noAnswer', 'We did not get an answer, so the round is not finished. What you typed is still here. Press “Create the round” once more. An unfinished copy may stay behind in the community. It is not a round.')
          : organizerErrorText(t, err));
      }
      setSaving(false);
    }
  };

  const unfinishedNote = unfinished && !saving && (
    <Banner tone="warning" title={t('pilot.organize.create.unfinishedTitle', 'The round is there, but its rules are not saved yet')}>
      {t('pilot.organize.create.unfinished', 'Nobody can open it until they are. Check the dates and rules on this page, then save them. This does not create a second round.')}
    </Banner>
  );

  return (
    <>
      <AppHeader showBack title={t('pilot.organize.create.title', 'Start a round')} />
      <main id="main" tabIndex={-1} className={styles.page}>
        <form ref={formRef} noValidate onSubmit={(e) => void submit(e)} aria-busy={saving}>
          <div className={styles.stack}>
            {returning && unfinishedNote}
            <p className={styles.text}>
              {t('pilot.organize.create.intro', 'People write drafts together, then vote on them. You can change the dates and rules until voting opens. You cannot change the question.')}
            </p>
            <p className={styles.note}>
              {t('pilot.organize.create.membersOnly', 'The community has to be for members only, because drafts, names and votes belong to the people in it.')}
            </p>
          </div>

          <Section className={styles.gap} title={t('pilot.organize.create.what', 'What is being decided')}>
            <div className={styles.fields}>
              <Field
                label={t('pilot.organize.create.question', 'The question')}
                hint={t('pilot.organize.create.questionHint', 'One sentence. It is the title of the round, in every message and on the public result.')}
                value={title}
                onChange={setTitle}
                error={titleMissing ? t('pilot.organize.create.questionMissing', 'Write the question first.') : null}
                limit={QUESTION_LIMIT}
                multiline
                rows={2}
                required
                disabled={saving || !!unfinished}
              />
              <Field
                label={t('pilot.organize.create.context', 'A paragraph of context')}
                hint={t('pilot.organize.create.contextHint', 'Why this is being decided now, and what happens with the result. It becomes public with the result.')}
                value={brief}
                onChange={setBrief}
                limit={CONTEXT_LIMIT}
                multiline
                rows={5}
                disabled={saving || !!unfinished}
              />
            </div>
          </Section>

          <SettingsFields form={form} onChange={setForm} problems={problems} disabled={saving} />

          <div className={`${styles.stack} ${styles.gap}`}>
            {!returning && unfinishedNote}
            {error && <Banner tone="error">{error}</Banner>}
            {tried && !saving && (titleMissing || hasProblems(problems)) && (
              <Banner tone="error">{t('pilot.organize.fixAbove', 'Something above needs another look. It is marked in red.')}</Banner>
            )}
            <Button type="submit" size="lg" fullWidth loading={saving}>
              {unfinished ? t('pilot.organize.create.saveRules', 'Save the rules') : t('pilot.organize.create.submit', 'Create the round')}
            </Button>
            {saving && (
              <p className={styles.note} role="status">
                {t('pilot.organize.create.saving', 'This takes several seconds. Your server may ask you to approve it. Keep this page open.')}
              </p>
            )}
          </div>
        </form>
      </main>
    </>
  );
};

export default CreateRoundPage;
