import React, { useSyncExternalStore } from 'react';
import { pageStatus } from '../../services/liveSync';
import styles from './LiveStatus.module.scss';

/**
 * The page's one polite status region (PLAN.md 5.5.4): mount it once per page,
 * present from the first render, and say things through `pageStatus.say()`
 * (services/liveSync.ts), which keeps it to one message per burst. Unseen:
 * every message it carries is also on screen.
 */
const LiveStatusRegion: React.FC = () => {
  const text = useSyncExternalStore(pageStatus.subscribe, pageStatus.current, () => '');
  return (
    <div className={styles.region} role="status" aria-atomic="true">
      {text}
    </div>
  );
};

export default LiveStatusRegion;
