import React, { useState } from 'react';
import { Button, SearchableSelect } from '../../shared';
import { useI18n } from '../../../i18n';
import { isBeta, isPilot } from '../../../appMode';
import PhotoPicker from '../../identity/PhotoPicker';
import { type DigitalAgent } from '../../identity/agent/digitalAgentStore';
import { type Persona } from '../../../services/demo/fixtures/identity';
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
  voucher: Persona;
  onContinue: (fields: AgentFields) => void;
  /** Omitted when this is the flow's first step (direct entry, no invite). */
  onBack?: () => void;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
}

// No "Skip for now" here: "already onboarded" is decided by the real profile
// contract (userSlice.ts's fetchContracts), and skipping writes none, so a
// skipper was sent back to /welcome on every later sign-in (S46).
const AgentStep: React.FC<Props> = ({ agent, voucher, onContinue, onBack, headingRef }) => {
  const { t, locale } = useI18n();
  const [displayName, setDisplayName] = useState(agent?.displayName ?? '');
  const [photo, setPhoto] = useState(agent?.photo ?? '');
  const [country, setCountry] = useState(agent?.country ?? '');
  // Single primary language (legacy multi-language agents collapse to their first).
  const [language, setLanguage] = useState(agent?.languages?.[0] || (isPilot ? locale : voucher.languages?.[0]) || '');

  // S42 — an organisation account's name is the organisation's, not a person's.
  const isOrganisation = agent?.accountKind === 'organisation';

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
          : t('onboarding.agent.lead', 'Your profile represents you in deliberations. You can change any of this later.')}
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
          {isPilot && <>{' '}<span aria-hidden className={styles.required}>*</span></>}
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
          autoComplete="name"
          required={isPilot || undefined}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor="agent-country">
          {t('onboarding.agent.country', 'Your country')}{' '}
          <span aria-hidden className={styles.required}>*</span>
        </label>
        <SearchableSelect
          options={[
            ...COUNTRIES.map((c) => ({ value: c.code, label: getCountryName(c.code, locale), icon: c.flag })),
            { value: OTHER_COUNTRY.code, label: OTHER_COUNTRY.name, icon: OTHER_COUNTRY.flag },
          ]}
          value={country}
          onChange={setCountry}
          placeholder={t('onboarding.agent.countryPlaceholder', 'Select your country')}
        />
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor="agent-language">
          {isBeta ? t('beta.agent.language', 'Language you speak') : t('onboarding.agent.language', 'Your language')}
        </label>
        <SearchableSelect
          options={LANGUAGE_OPTIONS}
          value={language}
          onChange={setLanguage}
          placeholder={t('onboarding.agent.languagePlaceholder', 'Select your language')}
        />
      </div>

      <div className={styles.actions}>
        <Button fullWidth size="lg" onClick={submit} disabled={!country || (isPilot && !displayName.trim())}>
          {t('common.continue', 'Continue')}
        </Button>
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
