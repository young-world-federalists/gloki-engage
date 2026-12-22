import React from 'react';
import { Construction } from 'lucide-react';
import { useT } from '../../i18n';
import { isStaging } from '../../appMode';
import styles from './DemoNotice.module.scss';

/**
 * The staging site's line at the top of every page (docs/STAGING_AND_MAIN.md):
 * new parts are tried here first, so nobody takes it for the main site. It
 * links to the main site when the build names it (VITE_MAIN_SITE_URL).
 * The same slim strip as the demo notice; nothing in other builds.
 */
const StagingNotice: React.FC = () => {
  const t = useT();
  if (!isStaging) return null;
  const mainSite = import.meta.env.VITE_MAIN_SITE_URL;

  return (
    <aside className={styles.demo} role="note">
      {mainSite && (
        <a className={styles.skip} href="#main">
          {t('nav.skipToContent', 'Skip to content')}
        </a>
      )}
      <div className={styles.inner}>
        <Construction size={16} aria-hidden className={styles.icon} />
        <p className={styles.text}>
          <span className={styles.long}>
            {t('staging.notice', 'This is the Gloki test site. New parts are tried here first and may change.')}
          </span>
          <span className={styles.short}>
            {t('staging.noticeShort', 'Test site: new parts may change.')}
          </span>
        </p>
        {mainSite && (
          <a className={styles.link} href={mainSite}>
            {t('staging.mainSite', 'Main site')}
          </a>
        )}
      </div>
    </aside>
  );
};

export default StagingNotice;
