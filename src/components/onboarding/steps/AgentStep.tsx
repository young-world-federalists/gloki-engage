import React, { useState } from 'react';
import { Button, SearchableSelect } from '../../shared';
import { LOCALES, STORAGE_KEY, useI18n, type Locale } from '../../../i18n';
import { isBeta, isPilot } from '../../../appMode';
import PhotoPicker from '../../identity/PhotoPicker';
import { type DigitalAgent } from '../../identity/agent/digitalAgentStore';
import { COUNTRIES, OTHER_COUNTRY, getCountryName } from '../../../utils/countries';
import { LANGUAGE_OPTIONS } from '../../../utils/languages';
import styles from './steps.module.scss';

interface AgentFields {
  displayName: string;
  photo: string;
  country: string;
  languages: string[];
}

interface Props {
  agent: DigitalAgent | null;
  onContinue: (fields: AgentFields) => void;
  /** Omitted when this is the flow's first step (direct entry, no invite). */
  onBack?: () => void;
  /** Pilot: the flow waits on this step until the node has the profile. */
  saving?: boolean;
  /** Pilot: the last save did not reach the node. */
  failed?: boolean;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}

/**
 * The language to offer first: the one the app is in, which is the person's own
 * choice when they made one and their phone's otherwise. Only when the app fell
 * back to English, because it speaks none of the phone's languages, the phone's
 * first one instead (Danish, say): the profile knows more languages than the app.
 */
function startLanguage(locale: Locale): string {
  const theirs = navigator.languages.map((tag) => tag.toLowerCase().split('-')[0]);
  let chosen = false;
  try {
    chosen = localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    /* storage blocked: nothing was chosen */
  }
  if (chosen || LOCALES.some((l) => theirs.includes(l.code))) return locale;
  return theirs.find((code) => LANGUAGE_OPTIONS.some((o) => o.value === code)) ?? locale;
}

// No "Skip for now" here: "already onboarded" is decided by the real profile
// contract (userSlice.ts's fetchContracts), and skipping writes none, so a
// skipper was sent back to /welcome on every later sign-in (S46).
const AgentStep: React.FC<Props> = ({ agent, onContinue, onBack, saving, failed, headingRef }) => {
  const { t, locale } = useI18n();
  const [displayName, setDisplayName] = useState(agent?.displayName ?? '');
  const [photo, setPhoto] = useState(agent?.photo ?? '');
  const [country, setCountry] = useState(agent?.country ?? '');
  // Single primary language (legacy multi-language agents collapse to their first).
  // The default is never a sample person's.
  const [language, setLanguage] = useState(() => agent?.languages?.[0] || startLanguage(locale));

  // S42 — an organisation account's name is the organisation's, not a person's.
  const isOrganisation = agent?.accountKind === 'organisation';

  // In the beta the person asked to vouch must see a name, so a name is needed
  // (any name people know you by). The pilot needs one too: drafts and
  // co-signatures are read by name. The full app keeps it optional.
  const nameNeeded = isBeta || isPilot;
  const noName = nameNeeded && !displayName.trim();
  const noCountry = !country;
  const missing = noName && noCountry
    ? t('onboarding.agent.missingBoth', 'Add your name and choose your country to continue.')
    : noName
      ? t('onboarding.agent.missingName', 'Add your name to continue.')
      : noCountry
        ? t('onboarding.agent.missingCountry', 'Choose your country to continue.')
        : '';
  const needed = <span className={styles.requiredWord}>{isPilot ? t('pilot.shared.field.required', '(required)') : t('onboarding.agent.requiredWord', '(needed)')}</span>;

  const submit = () =>
    onContinue({ displayName: displayName.trim(), photo, country, languages: language ? [language] : [] });

  return (
    <section className={styles.step}>
      <h1 className={styles.heading} tabIndex={-1} ref={headingRef}>
        {t('onboarding.agent.title', 'Create your profile')}
      </h1>
      <p className={styles.lead}>
        {isBeta
          ? t('beta.agent.lead', 'This is how other people on Gloki see you. You can change any of this later.')
          : t('onboarding.agent.lead', 'This is how other people on Gloki see you. You can change it later.')}
      </p>

      <div className={styles.photoRow}>
        <PhotoPicker
          value={photo}
          onChange={setPhoto}
          label={t('onboarding.agent.photo', 'Add a photo (optional)')}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor="agent-name">
          {isOrganisation ? t('beta.agent.orgName', 'Organisation name') : t('onboarding.agent.name', 'Your name')}
          {nameNeeded && <> {needed}</>}
        </label>
        <input
          id="agent-name"
          className={styles.input}
          type="text"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder={
            isOrganisation
              ? t('beta.agent.orgNamePlaceholder', 'The name people know it by')
              : t('onboarding.agent.namePlaceholder', 'How should we call you?')
          }
          autoComplete={isOrganisation ? 'organization' : 'name'}
          aria-required={nameNeeded || undefined}
          aria-describedby={isOrganisation ? undefined : 'agent-name-hint'}
        />
        {!isOrganisation && (
          <p id="agent-name-hint" className={styles.fieldHint}>
            {t('onboarding.agent.nameHint', 'The name people know you by. It does not have to be your legal name.')}
          </p>
        )}
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel} id="agent-country-label" htmlFor="agent-country">
          {t('onboarding.agent.country', 'Your country')} {needed}
        </label>
        <SearchableSelect
          id="agent-country"
          // Named by the label and the chosen value, so "Kenya" is spoken.
          ariaLabelledBy="agent-country-label"
          options={[
            ...COUNTRIES.map((c) => ({ value: c.code, label: getCountryName(c.code, locale), icon: c.flag })),
            { value: OTHER_COUNTRY.code, label: OTHER_COUNTRY.name, icon: OTHER_COUNTRY.flag },
          ]}
          value={country}
          onChange={setCountry}
          placeholder={t('onboarding.agent.countryPlaceholder', 'Select your country')}
        />
        <p className={styles.fieldHint}>{t('onboarding.agent.countryHint', 'Shown on your profile.')}</p>
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel} id="agent-language-label" htmlFor="agent-language">
          {isBeta ? t('beta.agent.language', 'Language you speak') : t('onboarding.agent.language', 'Your language')}
        </label>
        <SearchableSelect
          id="agent-language"
          ariaLabelledBy="agent-language-label"
          options={LANGUAGE_OPTIONS}
          value={language}
          onChange={setLanguage}
          placeholder={t('onboarding.agent.languagePlaceholder', 'Select your language')}
        />
      </div>

      <div className={styles.know}>
        <p>{t('onboarding.agent.visible', 'Anyone can see your name, photo and country.')}</p>
        {isBeta && (
          <p>{t('beta.node.know.read', 'Whoever runs your node can read what you store on it. It is not encrypted yet.')}</p>
        )}
      </div>

      <div className={styles.actions}>
        <Button fullWidth size="lg" onClick={submit} loading={saving} disabled={noName || noCountry} aria-describedby={missing ? 'agent-missing' : undefined}>
          {t('common.continue', 'Continue')}
        </Button>
        {missing && <p id="agent-missing" className={styles.missing}>{missing}</p>}
        {failed && !saving && (
          <p className={styles.missing} role="alert">
            {t('onboarding.ready.failed', 'Your profile was not saved. Check your connection and try again.')}
          </p>
        )}
        {onBack && (
          <div className={styles.secondaryActions}>
            <Button variant="ghost" onClick={onBack}>
              {t('common.back', 'Back')}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
};

export default AgentStep;
