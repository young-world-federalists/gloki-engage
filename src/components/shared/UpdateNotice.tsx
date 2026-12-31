import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Banner from './Banner';
import Button from './Button';
import { useT } from '../../i18n';
import { hasUnsentText, isOutOfDate, onUpdateState, reloadNow, sendingBallot } from '../../services/appUpdate';
import styles from './UpdateNotice.module.scss';

/**
 * Shown when the site was published again while this page was open and the
 * page was not reloaded for the person (services/appUpdate.ts says when):
 * they have text that is not sent yet, a write is on its way, only a small part did
 * not load, or a reload was just tried. Stays until
 * the page is reloaded; there is nothing to dismiss, the page is out of date.
 */
const UpdateNotice: React.FC = () => {
  const t = useT();
  const outOfDate = useSyncExternalStore(onUpdateState, isOutOfDate);
  // A secret ballot on its way: reloading now would cut it off, so the button waits for it.
  const ballot = useSyncExternalStore(onUpdateState, sendingBallot);
  const [unsent, setUnsent] = useState(hasUnsentText);
  const [reload, setReload] = useState<'asking' | 'failed' | null>(null);
  // Text can be typed, sent, or gone with its page while the notice stands.
  useEffect(() => {
    if (!outOfDate) return;
    const timer = setInterval(() => setUnsent(hasUnsentText()), 500);
    return () => clearInterval(timer);
  }, [outOfDate]);
  if (!outOfDate) return null;
  const press = async () => {
    setReload('asking');
    if (!(await reloadNow())) setReload(sendingBallot() ? null : 'failed');
  };
  return (
    <div className={styles.notice}>
      <Banner
        tone="warning"
        title={t('update.title', 'Gloki was updated while this page was open')}
        action={
          <Button onClick={press} loading={reload === 'asking'} disabled={ballot}>
            {t('update.reload', 'Reload the page')}
          </Button>
        }
      >
        {ballot
          ? t('update.ballotOnItsWay', 'Your secret ballot is still being sent. Wait until this page says the ballot boxes have it, then reload.')
          : reload === 'failed'
          ? t('update.stillOffline', 'There is still no connection. Try again in a moment.')
          : unsent
            ? t(
                'update.body',
                'Parts of this page no longer load. Copy any text you have not sent yet, then reload. What you sent before is not affected.',
              )
            : t('update.bodyNoText', 'Parts of this page no longer load. Reload the page. What you sent before is not affected.')}
      </Banner>
    </div>
  );
};

export default UpdateNotice;
