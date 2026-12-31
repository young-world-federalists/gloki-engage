import React, { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../../i18n';
import { moments, rules, saveRoundSettings } from '../../../services/pilot';
import { voteNow } from '../../../services/pathway/voteClock';
import { useRound } from '../../../pages/pilot/RoundContext';
import { Banner, Button, useToast } from '../../shared';
import { Section, whenText } from '../shared';
import { focusFirstProblem } from './focusProblem';
import SettingsFields from './SettingsFields';
import { formFrom, formProblems, hasProblems, LIVE_MOMENTS, NUMBER_RULES, settingsFrom, type LiveMoment } from './settingsForm';
import { whenBoth } from './whenBoth';
import { methodName, momentName, organizerErrorText, ruleName } from './words';
import styles from './organize.module.scss';

/** The round's dates and rules as they stand. */
const Facts: React.FC = () => {
  const { t, locale } = useI18n();
  const { round: { settings }, round } = useRound();
  const facts: [string, string][] = [
    // Voting may have been opened before the announced end of writing, so once it is open that date says nothing.
    ...(round.ballot ? [] : [[t('pilot.organize.dates.joinBy', 'Joining and writing end'), whenBoth(t, settings.joinBy, locale)] as [string, string]]),
    [t('pilot.organize.dates.voteCloses', 'Voting closes'), whenBoth(t, settings.voteCloses, locale)],
    [t('pilot.organize.method.title', 'Which ballot decides'), methodName(t, settings.decides)],
    ...moments.stillToCome(round, moments.momentsOf(round)).map((m): [string, string] => [
      (LIVE_MOMENTS as readonly string[]).includes(m.key) ? momentName(t, m.key as LiveMoment) : m.key,
      whenText(m.at, locale),
    ]),
    ...NUMBER_RULES.map((rule): [string, string] => [ruleName(t, rule), String(settings[rule])]),
  ];
  return (
    <dl className={styles.facts}>
      {facts.map(([name, value]) => (
        <React.Fragment key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
};

/** The form, opened on the settings as they were at that moment. */
const EditForm: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { t } = useI18n();
  const toast = useToast();
  const { ref, round, reload } = useRound();
  const formRef = useRef<HTMLFormElement>(null);
  // The button that opened the form has gone, so focus goes on to the form.
  useEffect(() => { formRef.current?.focus(); }, []);
  const [form, setForm] = useState(() => formFrom(round.settings));
  const [now, setNow] = useState(voteNow);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problems = tried ? formProblems(form, now, true) : {};

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const at = voteNow();
    setNow(at);
    setTried(true);
    setError(null);
    if (hasProblems(formProblems(form, at, true))) {
      focusFirstProblem(formRef.current);
      return;
    }
    const settings = settingsFrom(form, round.settings);
    const wrong = rules.settingsProblem(settings);
    if (wrong) {
      console.error('[Pilot] the round’s settings cannot be used:', wrong);
      setError(organizerErrorText(t, 'pilot/bad-settings: '));
      return;
    }
    setSaving(true);
    try {
      await saveRoundSettings(ref, settings);
      // If the read fails, the page and the next edit still go by what was saved, not by the old dates.
      await reload({ settings });
      toast.show({ message: t('pilot.organize.settings.saved', 'Saved. Everyone sees the new dates and rules.'), tone: 'success' });
      onClose();
    } catch (err) {
      console.error('[Pilot] could not save the settings', err);
      setError(organizerErrorText(t, err));
      setSaving(false);
    }
  };

  return (
    <form ref={formRef} tabIndex={-1} aria-label={t('pilot.organize.settings.edit', 'Change dates or rules')} noValidate className={`${styles.stack} ${styles.target}`} onSubmit={(e) => void save(e)} aria-busy={saving}>
      <SettingsFields level={3} form={form} onChange={setForm} problems={problems} disabled={saving} />
      {error && <Banner tone="error">{error}</Banner>}
      {tried && hasProblems(problems) && (
        <Banner tone="error">{t('pilot.organize.fixAbove', 'Something above needs another look. It is marked in red.')}</Banner>
      )}
      <div className={styles.actions}>
        <Button type="submit" loading={saving}>{t('pilot.organize.settings.save', 'Save')}</Button>
        <Button variant="ghost" disabled={saving} onClick={onClose}>{t('pilot.organize.settings.cancel', 'Keep it as it was')}</Button>
      </div>
      {saving && <p className={styles.note} role="status">{t('pilot.organize.settings.saving', 'Saving. This takes a few seconds.')}</p>}
    </form>
  );
};

/** The round's dates and rules: to change until voting opens, to read afterwards. */
const SettingsSection: React.FC = () => {
  const { t } = useI18n();
  const { round } = useRound();
  const [editing, setEditing] = useState(false);
  const fixed = !!round.ballot || round.phase !== 'writing';
  // And back to the button when the form closes.
  const button = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) button.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  return (
    <Section title={t('pilot.organize.settings.title', 'Dates and rules')}>
      <p className={styles.note}>
        {fixed
          ? t('pilot.organize.settings.fixed', 'These are fixed. People voted, or are voting, under them, so nobody can change them any more.')
          : t('pilot.organize.settings.open', 'You can change these until voting opens. Tell people when you do.')}
      </p>
      {editing && !fixed ? <EditForm onClose={() => setEditing(false)} /> : (
        <>
          <Facts />
          {!fixed && (
            <div className={styles.actions}>
              <Button ref={button} variant="secondary" onClick={() => setEditing(true)}>{t('pilot.organize.settings.edit', 'Change dates or rules')}</Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
};

export default SettingsSection;
