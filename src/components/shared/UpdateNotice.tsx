import React, { useSyncExternalStore } from 'react';
import Banner from './Banner';
import Button from './Button';
import { useT } from '../../i18n';
import { onUpdateState, reloadNow, updateState } from '../../services/appUpdate';

/**
 * Shown when the site was published again while this page was open and the
 * page was not reloaded for the person (services/appUpdate.ts says when):
 * they have text that is not sent yet, or a reload was just tried. Stays until
 * the page is reloaded; there is nothing to dismiss, the page is out of date.
 */
const UpdateNotice: React.FC = () => {
  const t = useT();
  const state = useSyncExternalStore(onUpdateState, updateState);
  if (state !== 'stale') return null;
  return (
    <Banner
      tone="warning"
      title={t('update.title', 'Gloki was updated while this page was open')}
      action={
        <Button onClick={reloadNow}>
          {t('update.reload', 'Reload the page')}
        </Button>
      }
    >
      {t(
        'update.body',
        'Parts of this page no longer load. Copy any text you have not sent yet, then reload. What you sent before is not affected.',
      )}
    </Banner>
  );
};

export default UpdateNotice;
