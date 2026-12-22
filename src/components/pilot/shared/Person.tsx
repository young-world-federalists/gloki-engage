import React from 'react';
import clsx from 'clsx';
import { CountryFlag } from '../../shared';
import { useT } from '../../../i18n';
import { knownCountry } from './country';
import styles from './Person.module.scss';

interface PersonProps {
  /** Display name; empty when the profile has none yet. */
  name: string | null | undefined;
  /** Alpha-2 code, or empty: then no flag. */
  country?: string | null;
  size?: 'sm' | 'md';
  className?: string;
}

/** A person's flag and name, inline. A long name wraps; it is never cut. */
const Person: React.FC<PersonProps> = ({ name, country, size = 'md', className }) => {
  const t = useT();
  const code = knownCountry(country);
  return (
    <span className={clsx(styles.person, styles[size], className)}>
      {code && <CountryFlag code={code} size={size} className={styles.flag} />}
      <bdi className={styles.name}>{name?.trim() || t('pilot.shared.person.unnamed', 'A member')}</bdi>
    </span>
  );
};

export default Person;
