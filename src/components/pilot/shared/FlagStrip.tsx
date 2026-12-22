import React from 'react';
import clsx from 'clsx';
import { CountryFlag } from '../../shared';
import { useT } from '../../../i18n';
import { knownCountry } from './country';
import styles from './FlagStrip.module.scss';

interface FlagStripProps {
  /** One entry per member. Without a country a member counts, and adds no flag. */
  people: readonly { country?: string | null }[];
  /** Small flags beside the words, the first few only. */
  compact?: boolean;
  className?: string;
}

const COMPACT_FLAGS = 6;

/** "12 members from 5 countries", with one flag per country. Nothing when nobody is here. */
const FlagStrip: React.FC<FlagStripProps> = ({ people, compact, className }) => {
  const t = useT();
  if (people.length === 0) return null;

  const codes = [...new Set(people.map((p) => knownCountry(p.country)).filter(Boolean))];
  const members = people.length === 1
    ? t('pilot.shared.flags.member', '1 member')
    : t('pilot.shared.flags.members', '{n} members', { n: people.length });
  const countries = codes.length === 1
    ? t('pilot.shared.flags.country', '1 country')
    : t('pilot.shared.flags.countries', '{n} countries', { n: codes.length });
  const shown = compact ? codes.slice(0, COMPACT_FLAGS) : codes;
  const more = codes.length - shown.length;

  return (
    <div className={clsx(styles.strip, compact && styles.compact, className)}>
      <p className={styles.words}>
        {codes.length === 0 ? members : t('pilot.shared.flags.from', '{members} from {countries}', { members, countries })}
      </p>
      {codes.length > 0 && (
        <span className={styles.flags}>
          {shown.map((code) => <CountryFlag key={code} code={code} size={compact ? 'sm' : 'lg'} />)}
          {more > 0 && <span className={styles.more}>+{more}</span>}
        </span>
      )}
    </div>
  );
};

export default FlagStrip;
