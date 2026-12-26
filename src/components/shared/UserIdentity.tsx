import React from 'react';
import clsx from 'clsx';
import { useT } from '../../i18n';
import CountryFlag from './CountryFlag';
import PersonFigure from './PersonFigure';
import PersonName from './PersonName';
import type { TrustState } from '../../services/trustModel';
import styles from './UserIdentity.module.scss';

interface UserIdentityProps {
  /** Display name, already composed + translated (e.g. "Mei Chen"). */
  name: string;
  /** Their agent id: the name then opens their page (PersonName). Not inside a link or button. */
  personId?: string;
  /** ISO 3166-1 alpha-2 code; renders a flag BEFORE the name when present. */
  countryCode?: string;
  /** Web-of-trust state; a verified member gets a small blue person after the name. */
  trustState?: TrustState;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Canonical inline identity: [flag] Name [verified person].
 * - Country flag (when known) BEFORE the name (reuses CountryFlag's accessible label).
 * - A verified member gets a small blue person figure AFTER the name: blue means
 *   "in" (21 Dec 2026; it replaces the green shield). Members who are not verified
 *   get no mark (absence = not verified), so the adornment never adds noise. The
 *   mark has no text, so its aria-label ("Verified") is its name.
 * Replaces the text TrustBadge in feed/byline contexts; the dedicated verification
 * page (IdentityTrust) keeps the full descriptive TrustBadge.
 */
const UserIdentity: React.FC<UserIdentityProps> = ({
  name,
  personId,
  countryCode,
  trustState,
  size = 'sm',
  className,
}) => {
  const t = useT();
  const verified = trustState === 'verified';
  return (
    <span className={clsx(styles.identity, styles[size], className)}>
      {countryCode && <CountryFlag code={countryCode} size="sm" className={styles.flag} />}
      <PersonName id={personId} name={name} className={styles.name} />
      {verified && (
        <span role="img" aria-label={t('trust.verified', 'Verified')} className={styles.mark}>
          <PersonFigure state="in" size={size === 'md' ? 8 : 7} />
        </span>
      )}
    </span>
  );
};

export default UserIdentity;
