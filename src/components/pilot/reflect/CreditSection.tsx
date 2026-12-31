import React, { useRef, useState } from 'react';
import { Banner, Button, useToast } from '../../shared';
import { errorCode, LoadState, Section, errorText, isUnsure, useLoad } from '../shared';
import { useI18n } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listCredits, listMembers, rules, setCredit, type CreditChoice } from '../../../services/pilot';
import { useAppSelector } from '../../../store/hooks';
import CreditEntry from './CreditEntry';
import NameStays from './NameStays';
import { creditFor } from './creditFor';
import { focusHeading } from './focusHeading';
import PublishedAs from './PublishedAs';
import RadioRows from './RadioRows';
import styles from './reflect.module.scss';

/** "How do you want to be named?" Open from the close of voting until the organizer publishes, for everyone alike; after that, how they are named. `coAuthor`: whether to call this person one. */
const CreditSection: React.FC<{ coAuthor: boolean }> = ({ coAuthor }) => {
  const { t } = useI18n();
  const toast = useToast();
  const { ref, round, phase, reload } = useRound();
  const agent = useAppSelector((s) => s.user.publicKey);
  const open = rules.creditProblem(phase, !!round.record) === null;
  const block = useRef<HTMLDivElement>(null);

  // The members' list holds the names the published record is made from.
  const state = useLoad(async () => {
    if (!open) return null;
    const [members, credits] = await Promise.all([listMembers(ref), listCredits(ref)]);
    return {
      members,
      choice: credits.find((c) => rules.sameAgent(c.agent, agent))?.choice ?? null,
    };
  }, [ref, open, agent]);

  const [picked, setPicked] = useState<CreditChoice | null>(null);
  const [savedNow, setSavedNow] = useState<CreditChoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // A save that may have arrived without an answer: from then on nobody knows which choice stands, also not
  // from a read, since it can still arrive after that. Only a save that is answered settles it (the newest counts).
  const [unconfirmed, setUnconfirmed] = useState(false);

  if (round.record) {
    return <Section title={t('pilot.reflect.published.title', 'How you are named')}><PublishedAs record={round.record} /></Section>;
  }
  const title = t('pilot.reflect.credit.title', 'How do you want to be named?');
  if (!open) {
    return (
      <Section title={title}>
        <p className={styles.text}>
          {coAuthor
            ? t('pilot.reflect.credit.later', 'You are a co-author of what this round decides. You can choose here once voting has closed, until the result is published.')
            : t('pilot.reflect.credit.laterPlain', 'You can choose here once voting has closed, until the result is published.')}
        </p>
      </Section>
    );
  }

  const labels: Record<CreditChoice, string> = {
    full: t('pilot.reflect.credit.full', 'Full name and country'),
    first: t('pilot.reflect.credit.first', 'First name and country'),
    country: t('pilot.reflect.credit.country', 'Country only'),
    none: t('pilot.reflect.credit.none', 'Not listed'),
  };
  const choices: CreditChoice[] = ['full', 'first', 'country', 'none'];

  const save = async (choice: CreditChoice) => {
    setSaving(true);
    setError(null);
    try {
      await setCredit(ref, choice);
      setSavedNow(choice);
      setUnconfirmed(false);
      // The button goes away once the choice is saved.
      focusHeading(block.current);
      toast.show({ message: t('pilot.reflect.credit.done', 'Your choice is saved'), tone: 'success' });
    } catch (e) {
      console.error('[Pilot] could not save the credit choice', e);
      setError(e);
      // Also when the approval window was closed, or for a reason nobody named: it may have been sent before that.
      if (['no-answer', 'approval-closed', 'failed'].includes(errorCode(e) ?? 'failed')) {
        setSavedNow(null);
        setUnconfirmed(true);
      }
      // Published in the meantime: read the round again so the page says so.
      if (errorCode(e) === 'already-published') void reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title={title}>
      <LoadState state={state}>
        {(data) => {
          const saved = savedNow ?? data?.choice ?? null;
          const value = picked ?? saved;
          // Another error says its own sentence first; this one stays until a save is answered.
          const unsure = unconfirmed && !saving && (error === null || isUnsure(error));
          return (
            <div ref={block} className={styles.stack}>
              <p className={styles.text}>
                {coAuthor
                  ? t('pilot.reflect.credit.intro', 'You are a co-author. The public result page and the resolution document name you the way you choose here, and no other way.')
                  : t('pilot.reflect.credit.introPlain', 'The public result page and the resolution document name you the way you choose here, and no other way.')}
              </p>
              <RadioRows
                legend={title}
                hideLegend
                options={choices.map((choice) => ({ value: choice, label: labels[choice], detail: <CreditEntry credit={creditFor(data?.members ?? [], agent, choice)} /> }))}
                value={value}
                onChange={(choice) => { setPicked(choice); setError(null); }}
                disabled={saving}
              />
              {unsure && (
                <Banner tone="error">
                  {t('pilot.reflect.credit.noAnswer', 'We did not get an answer, so we do not know which choice is saved. Choose how you want to be named, then press “Save my choice” once more. Doing it twice changes nothing.')}
                </Banner>
              )}
              {error !== null && !isUnsure(error) && <Banner tone="error">{errorText(t, error)}</Banner>}
              {value !== null && (unconfirmed || value !== saved) && (
                <div className={styles.actions}>
                  <Button loading={saving} onClick={() => void save(value)}>{t('pilot.reflect.credit.save', 'Save my choice')}</Button>
                </div>
              )}
              <p className={styles.note}>
                {t('pilot.reflect.credit.places', 'With a name, your country is always printed beside it. With “Country only” your name is left out, and your country is printed only when at least three members come from it. Otherwise the page gives your region, or no place at all when too few members come from there too.')}
              </p>
              <p className={styles.note}>
                {t('pilot.reflect.credit.also', 'If you are listed and wrote a draft on the ballot, the page says so. The page also counts all members by country or region, without names.')}
              </p>
              <NameStays />
              <p className={styles.text} role="status">
                {unconfirmed ? null : saved
                  ? t('pilot.reflect.credit.current', 'Your saved choice: {choice}. You can change it until the organizer publishes the result.', { choice: labels[saved] })
                  : t('pilot.reflect.credit.unset', 'You have not chosen yet. Choose before the organizer publishes the result. Without a choice, you are not listed.')}
              </p>
            </div>
          );
        }}
      </LoadState>
    </Section>
  );
};

export default CreditSection;
