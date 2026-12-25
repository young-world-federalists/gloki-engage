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
        ? t('council.f.names.published', 'This app has no way to change the published result or take a name off it.')
        : t('council.f.names.stays', 'Once the result is published, this app has no way to change it or take a name off it. Choose as if it stays for good: copies people saved cannot be taken back. If you are unsure, choose an option without your name.')}
    </p>
  );
};

export default NameStays;
