import React, { useState } from 'react';
import { Button, Modal, SearchableSelect } from '../shared';
import { useT } from '../../i18n';
import { COUNTRIES } from '../../utils/countries';
import type { AdopterType } from '../../services/demo/fixtures/mandate';
import styles from './OrganizationSignIn.module.scss';

const ORG_TYPES: AdopterType[] = ['youth-network', 'government', 'ngo', 'academic', 'intergov'];

export interface OrganizationSignInInput {
  name: string;
  type: AdopterType;
  country?: string;
}

interface OrganizationSignInProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: OrganizationSignInInput) => void;
  submitting?: boolean;
}

/**
 * S33 — how an organization gets into Gloki.
 *
 * Deliberately shorter than the member flow: no onboarding, no vouching, no
 * trust ladder, because none of that applies. An organization is a name, a
 * kind, and optionally a country — enough to appear honestly on a mandate's
 * public record of support.
 */
const OrganizationSignIn: React.FC<OrganizationSignInProps> = ({ isOpen, onClose, onSubmit, submitting }) => {
  const t = useT();
  const [name, setName] = useState('');
  const [type, setType] = useState<AdopterType>('ngo');
  const [country, setCountry] = useState('');

  const typeLabel = (option: AdopterType): string => {
    switch (option) {
      case 'youth-network': return t('mandate.typeYouth', 'Youth network');
      case 'government': return t('mandate.typeGov', 'Government');
      case 'ngo': return t('mandate.typeNgo', 'NGO');
      case 'academic': return t('mandate.typeAcademic', 'Academic');
      case 'intergov': return t('mandate.typeIntergov', 'International body');
    }
  };

  const canSubmit = name.trim().length > 0 && !submitting;

  const handleClose = () => {
    setName('');
    setType('ngo');
    setCountry('');
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      closeOnBackdrop={false}
      title={t('org.signIn.title', 'Sign in as an organisation')}
      closeLabel={t('common.close', 'Close')}
      footer={
        <>
          <Button variant="ghost" onClick={handleClose}>{t('common.cancel', 'Cancel')}</Button>
          <Button
            variant="primary"
            onClick={() => onSubmit({ name, type, country: country || undefined })}
            disabled={!canSubmit}
          >
            {submitting ? t('login.connecting', 'Connecting…') : t('org.signIn.submit', 'Continue')}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <p className={styles.intro}>
          {t(
            'org.signIn.intro',
            'Organisations can read finished mandates here. Endorsing a mandate or signing up to act on it is planned. For now it works in the demo only. Discussing and voting are for people.',
          )}
        </p>

        <p className={styles.declared}>
          {t('org.signIn.declared', 'Nobody checks this. It is kept only in this browser, and other people do not see it.')}
        </p>

        <label className={styles.field}>
          <span className={styles.label}>{t('org.signIn.nameLabel', 'Organisation name')}</span>
          <input
            className={styles.input}
            type="text"
            value={name}
            maxLength={80}
            placeholder={t('mandate.fieldOrgNamePlaceholder', 'e.g. Lake Region Youth Assembly')}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <div className={styles.field}>
          <span className={styles.label}>{t('mandate.fieldOrgType', 'Type of organisation')}</span>
          <div className={styles.chipRow} role="group" aria-label={t('mandate.fieldOrgType', 'Type of organisation')}>
            {ORG_TYPES.map((option) => {
              const selected = type === option;
              return (
                <button
                  key={option}
                  type="button"
                  className={selected ? `${styles.chip} ${styles.chipSelected}` : styles.chip}
                  aria-pressed={selected}
                  onClick={() => setType(option)}
                >
                  {typeLabel(option)}
                </button>
              );
            })}
          </div>
        </div>

        <div className={styles.field}>
          <span className={styles.label} id="org-country-label">
            {t('org.signIn.countryLabel', 'Where you’re based')}{' '}
            <span className={styles.optional}>{t('mandate.optional', 'optional')}</span>
          </span>
          <SearchableSelect
            ariaLabelledBy="org-country-label"
            options={COUNTRIES.map((c) => ({ value: c.code, label: c.name, icon: c.flag }))}
            value={country}
            onChange={setCountry}
            placeholder={t('org.signIn.countryPlaceholder', 'Search countries. Leave empty if international.')}
          />
        </div>
      </div>
    </Modal>
  );
};

export default OrganizationSignIn;
