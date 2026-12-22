import React from 'react';
import clsx from 'clsx';
import { GlokiMark, LanguageSwitcher } from '../shared';
import { SHOW_LANGUAGES } from '../../appMode';
import styles from './SignedOutTop.module.scss';

interface SignedOutTopProps {
  /** Wide pages (two columns from 1024px) let the row run to the same edge. */
  wide?: boolean;
}

/**
 * The brand row of the signed-out pages (the doors and the sign-in screen): the
 * mark, the wordmark and a hairline under them, as on the parent site's header.
 * The language switcher sits at its right edge in builds that show languages,
 * so a visitor can switch before reading any English.
 */
const SignedOutTop: React.FC<SignedOutTopProps> = ({ wide }) => (
  <header className={clsx(styles.top, wide && styles.wide)}>
    <p className={styles.brand}>
      <GlokiMark size={32} />
      <span>Gloki</span>
    </p>
    {SHOW_LANGUAGES && <LanguageSwitcher />}
  </header>
);

export default SignedOutTop;
