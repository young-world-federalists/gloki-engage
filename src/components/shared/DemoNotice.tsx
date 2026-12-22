import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { useT } from '../../i18n';
import { LEAVE_DEMO_STATE } from '../../hooks/useDemoMode';
import styles from './DemoNotice.module.scss';

/**
 * Shown at the top of every demo variant (docs/DEMO_MODE.md), so sample data
 * is never mistaken for real. Links to the same page without `?demo=true`,
 * leaving demo mode (the flag otherwise sticks to in-app navigation).
 *
 * A slim strip, not a Banner (21 Dec 2026): on a phone the shorter sentence
 * shows, so the notice takes about half the height it did. Not sticky on purpose:
 * with the sticky header it would take a quarter of a phone held on its side.
 */
const DemoNotice: React.FC = () => {
  const t = useT();
  const { pathname, search, hash } = useLocation();
  const params = new URLSearchParams(search);
  params.delete('demo');
  const query = params.toString();
  const realPath = `${pathname}${query ? `?${query}` : ''}${hash}`;

  return (
    <aside className={styles.demo} role="note">
      <div className={styles.inner}>
        <FlaskConical size={16} aria-hidden className={styles.icon} />
        <p className={styles.text}>
          <span className={styles.long}>
            {t('demoMode.notice', 'Demo: this page shows sample data. Nothing you do here reaches the network.')}
          </span>
          <span className={styles.short}>
            {t('demoMode.noticeShort', 'Demo: sample data. Nothing here reaches the network.')}
          </span>{' '}
          <Link className={styles.link} to={realPath} state={LEAVE_DEMO_STATE}>
            {t('demoMode.showReal', 'Show real data')}
          </Link>
        </p>
      </div>
    </aside>
  );
};

export default DemoNotice;
