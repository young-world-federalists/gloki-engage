import React from 'react';
import { useT } from '../../../i18n';
import styles from './reflect.module.scss';

/**
 * That a published name stays: the record is written once, and nothing in this
 * app hides a name on it (docs/PILOT.md, "Designed, not built"). Beside the
 * choice it also says what an unsure person can do; once `published`, only the fact.
 */
const NameStays: React.FC<{ published?: boolean }> = ({ published }) => {
  const t = useT();
  return (
    <p className={published ? styles.note : styles.text}>
      {published
        ? t('pilot.reflect.credit.staysPublished', 'The published result cannot be changed, and nobody can take a name off it.')
        : t('pilot.reflect.credit.stays', 'Once the result is published, nobody can change it or take a name off it. If you are unsure, choose an option without your name.')}
    </p>
  );
};

export default NameStays;
