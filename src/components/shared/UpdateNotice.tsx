import React, { useState, useSyncExternalStore } from 'react';
import Banner from './Banner';
import Button from './Button';
import { useT } from '../../i18n';
import { onUpdateState, reloadNow, updateState } from '../../services/appUpdate';

/**
 * Shown when the site was published again while this page was open and the
 * page was not reloaded for the person (services/appUpdate.ts says when):
 * they have text that is not sent yet, or a reload was just tried. Stays until
 * the page is reloaded; there is nothing to dismiss, the page is out of date.
 * With the connection gone it says that instead, and the button reloads only
 * once the site answers.
 */
const UpdateNotice: React.FC = () => {
  const t = useT();
  const state = useSyncExternalStore(onUpdateState, updateState);
  const [busy, setBusy] = useState(false);
  const [stillNone, setStillNone] = useState(false);
  if (state !== 'stale' && state !== 'offline') return null;

  const reload = async () => {
    setBusy(true);
    setStillNone(false);
    if (await reloadNow()) return;
    setBusy(false);
    setStillNone(true);
  };
  const offline = state === 'offline';

  return (
    <Banner
      tone="warning"
      title={offline
        ? t('update.offline.title', 'The connection dropped: part of this page did not load')
        : t('update.title', 'Gloki was updated while this page was open')}
      action={
        <Button loading={busy} onClick={() => void reload()}>
          {t('update.reload', 'Reload the page')}
        </Button>
      }
    >
      {offline
        ? t('update.offline.body', 'Copy any text you have not sent yet. When you are back online, reload the page. What you sent before is not affected.')
        : t(
            'update.body',
            'Parts of this page no longer load. Copy any text you have not sent yet, then reload. What you sent before is not affected.',
          )}
      {offline && stillNone && <p>{t('update.offline.still', 'Still no connection. Try again in a moment.')}</p>}
    </Banner>
  );
};

export default UpdateNotice;
