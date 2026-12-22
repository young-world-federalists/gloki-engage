import React from 'react';
import { useT } from '../../../i18n';
import styles from './reflect.module.scss';

/** Who answers for the pilot, from the build; empty when it names nobody. */
const CONTACT = String(import.meta.env.VITE_PILOT_CONTACT ?? '').trim();

/** That a published name stays, and whom to ask to take it off. */
const NameStays: React.FC = () => {
  const t = useT();
  return (
    <p className={styles.note}>
      {t('pilot.reflect.credit.stays', 'A published name stays on the public record.')}{' '}
      {CONTACT
        ? t('pilot.reflect.credit.removeContact', 'To ask for your name to be taken off the result page later, write to {contact}. Copies that others made, and the history of the public ledger, may keep it.', { contact: CONTACT })
        : t('pilot.reflect.credit.removeOrganizer', 'To ask for your name to be taken off the result page later, ask the organizer. Copies that others made, and the history of the public ledger, may keep it.')}
    </p>
  );
};

export default NameStays;
