import React from 'react';
import { useI18n } from '../../../i18n';
import type { PublishedCredit } from '../../../services/pilot';
import { getCountryName } from '../../../utils/countries';
import { unnamedText } from '../result/facts';
import { Person } from '../shared';
import styles from './reflect.module.scss';

/** A person's entry on the published result, in the words the page uses. */
const CreditEntry: React.FC<{ credit: PublishedCredit | null }> = ({ credit }) => {
  const { t, locale } = useI18n();
  if (!credit) return <>{t('pilot.reflect.credit.none.preview', 'Your name does not appear')}</>;
  if (!credit.name) return <span className={styles.phrase}>{unnamedText(t, credit, 1, locale)}</span>;
  return (
    <span className={styles.preview}>
      <Person name={credit.name} country={credit.country} size="sm" />
      {credit.country && <span>{getCountryName(credit.country, locale)}</span>}
    </span>
  );
};

export default CreditEntry;
