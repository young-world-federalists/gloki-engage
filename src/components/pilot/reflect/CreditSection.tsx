import React, { useState } from 'react';
import { Banner, Button, CountryFlag, useToast } from '../../shared';
import { LoadState, Person, Section, errorText, useLoad, whenText } from '../shared';
import { knownCountry } from '../shared/country';
import { useI18n } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { listCredits, listMembers, rules, setCredit, type CreditChoice, type Member } from '../../../services/pilot';
import { useAppSelector } from '../../../store/hooks';
import { getCountryName } from '../../../utils/countries';
import RadioRows from './RadioRows';
import styles from './reflect.module.scss';

/** A person's entry on the published result, for one choice. */
const Entry: React.FC<{ choice: CreditChoice; me: Member | undefined }> = ({ choice, me }) => {
  const { t, locale } = useI18n();
  const country = knownCountry(me?.country);
  const name = me?.name.trim() ?? '';
  if (choice === 'none') return <>{t('pilot.reflect.credit.none.preview', 'Your name does not appear')}</>;
  if (choice === 'country') return country ? <CountryFlag code={country} showName /> : <Person name="" size="sm" />;
  return (
    <span className={styles.preview}>
      {/* The first word of the name, as the published record takes it. */}
      <Person name={choice === 'first' ? name.split(/\s+/)[0] : name} country={country} size="sm" />
      {country && <span>{getCountryName(country, locale)}</span>}
    </span>
  );
};

/** "How do you want to be named?" Open from the result until the organizer publishes. */
const CreditSection: React.FC = () => {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { ref, round, phase } = useRound();
  const agent = useAppSelector((s) => s.user.publicKey);
  const open = phase === 'result';

  // The members' list holds the names the published record is made from.
  const state = useLoad(async () => {
    if (!open) return null;
    const [members, credits] = await Promise.all([listMembers(ref), listCredits(ref)]);
    return {
      me: members.find((m) => rules.sameAgent(m.agent, agent)),
      choice: credits.find((c) => rules.sameAgent(c.agent, agent))?.choice ?? null,
    };
  }, [ref, open, agent]);

  const [picked, setPicked] = useState<CreditChoice | null>(null);
  const [savedNow, setSavedNow] = useState<CreditChoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const title = t('pilot.reflect.credit.title', 'How do you want to be named?');
  if (!open) {
    return (
      <Section title={title}>
        <p className={styles.text}>
          {phase === 'counting'
            ? t('pilot.reflect.credit.counting', 'The ballots are being counted. You can choose here once the result is in.')
            : t('pilot.reflect.credit.later', 'You are a co-author of what this round decides. You can choose here once the result is in. Voting closes {when}.', { when: whenText(round.settings.voteCloses, locale) })}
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
      toast.show({ message: t('pilot.reflect.credit.done', 'Your choice is saved'), tone: 'success' });
    } catch (e) {
      console.error('[Pilot] could not save the credit choice', e);
      setError(e);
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
          if (round.record) {
            return (
              <>
                <p className={styles.text}>
                  {saved && saved !== 'none'
                    ? t('pilot.reflect.credit.published', 'The result is published, so this can no longer be changed. You asked to be named like this:')
                    : saved === 'none'
                      ? t('pilot.reflect.credit.publishedNone', 'The result is published. You asked not to be listed, so your name is not on it.')
                      : t('pilot.reflect.credit.publishedUnset', 'The result is published. You had not chosen how to be named, so your name is not on it.')}
                </p>
                {saved && saved !== 'none' && <p className={styles.text}><Entry choice={saved} me={data?.me} /></p>}
              </>
            );
          }
          return (
            <div className={styles.stack}>
              <p className={styles.text}>
                {t('pilot.reflect.credit.intro', 'You are a co-author. The public result page and the resolution document name you the way you choose here, and no other way.')}
              </p>
              <RadioRows
                legend={title}
                hideLegend
                options={choices.map((choice) => ({ value: choice, label: labels[choice], detail: <Entry choice={choice} me={data?.me} /> }))}
                value={value}
                onChange={setPicked}
                disabled={saving}
              />
              {error !== null && <Banner tone="error">{errorText(t, error)}</Banner>}
              {value !== null && value !== saved && (
                <div className={styles.actions}>
                  <Button loading={saving} onClick={() => void save(value)}>{t('pilot.reflect.credit.save', 'Save my choice')}</Button>
                </div>
              )}
              <p className={styles.note}>
                {t('pilot.reflect.credit.rules', 'A country is shown only when at least three of the people listed come from it. If you are listed and wrote a draft on the ballot, the page says so. The page also counts all members by country or region, without names.')}
              </p>
              <p className={styles.text} role="status">
                {saved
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
