import React, { useSyncExternalStore } from 'react';
import { useT } from '../../i18n';
import { onListProgress, type ListProgress } from '../../services/ibc';

let progress: ListProgress = 'none';
const subscribe = (changed: () => void) => onListProgress((p) => {
  progress = p;
  changed();
});

/**
 * Under "Signing you in…": while the list of the person's contracts is slow to come
 * (services/ibc.ts, `onListProgress`), says so, so that a weak connection does not look
 * like a page that hangs. Nothing while the list is quick.
 */
const SlowListNote: React.FC = () => {
  const t = useT();
  const now = useSyncExternalStore(subscribe, () => progress, () => 'none' as ListProgress);
  if (now === 'none') return null;
  return (
    <p role="status">
      {now === 'arriving'
        ? t('app.slowList.arriving', 'Your connection is slow. Still loading…')
        : t('app.slowList.waiting', 'This is taking longer than usual. Still waiting for your node…')}
    </p>
  );
};

export default SlowListNote;
