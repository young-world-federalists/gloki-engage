import React from 'react';
import { useT } from '../../../i18n';
import styles from './Join.module.scss';

/** The invite page for a link that is missing, cut short or garbled. */
const BrokenInvite: React.FC = () => {
  const t = useT();
  return (
    <div className={styles.moment}>
      <h1 className={styles.title}>{t('pilot.shared.inviteBroken.title', 'This invite link is not complete')}</h1>
      <p className={styles.lead}>
        {t('pilot.join.broken.body', 'Part of it is missing, which happens when a link is copied or forwarded. Ask the person who invited you for a fresh link, and tap it.')}
      </p>
    </div>
  );
};

export default BrokenInvite;
