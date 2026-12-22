import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { useT } from '../../i18n';
import { LEAVE_DEMO_STATE } from '../../hooks/useDemoMode';
import styles from './DemoNotice.module.scss';

/**
 * Shown at the top of every demo variant (docs/DEMO_MODE.md), so sample data
 * is never mistaken for real. Links to the same page without `?demo=true`,
 * leaving demo mode (the flag otherwise sticks to in-app navigation), or to
 * `leaveTo` where that page would not exist.
 *
 * A slim strip, not a Banner (21 Dec 2026): on a phone the shorter sentence
 * shows, so the notice takes about half the height it did. Not sticky on purpose:
 * with the sticky header it would take a quarter of a phone held on its side.
 */
const DemoNotice: React.FC<{ leaveTo?: string }> = ({ leaveTo }) => {
  const t = useT();
  const { pathname, search, hash } = useLocation();
  const params = new URLSearchParams(search);
  params.delete('demo');
  const query = params.toString();
  const realPath = `${pathname}${query ? `?${query}` : ''}${hash}`;

  return (
    <aside className={styles.demo} role="note">
      {/* Where the notice stands above the header, its link would be the first stop:
          the way past comes first. Hidden where the notice sits inside main. */}
      <a className={styles.skip} href="#main">
        {t('nav.skipToContent', 'Skip to content')}
      </a>
      <div className={styles.inner}>
        <FlaskConical size={16} aria-hidden className={styles.icon} />
        <p className={styles.text}>
          <span className={styles.long}>
            {t('demoMode.notice', 'Demo: these people and posts are made up. Nothing you do here is sent.')}
          </span>
          <span className={styles.short}>
            {t('demoMode.noticeShort', 'Demo: sample data. Nothing here reaches the network.')}
          </span>{' '}
          <Link className={styles.link} to={leaveTo ?? realPath} state={LEAVE_DEMO_STATE}>
            {t('demoMode.showReal', 'Leave the demo')}
          </Link>
        </p>
      </div>
    </aside>
  );
};

export default DemoNotice;
