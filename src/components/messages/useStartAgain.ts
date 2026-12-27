import { useState } from 'react';
import { useT } from '../../i18n';
import { useAlert } from '../shared/useAlert';
import { useFailure } from '../../hooks/useFailure';
import { startAgain, type TurningOn } from '../../services/messages';

/** "Start again with a new code", asked first: it drops what waits and shows as a changed key to others. */
export function useStartAgain(onCode: (pending: TurningOn) => void) {
  const t = useT();
  const fail = useFailure();
  const { showConfirm, alertElement } = useAlert();
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    const yes = await showConfirm(
      t('people.messages.againBody', 'Messages that are not on this phone can\u2019t be opened any more, also not from a copy. Your block list is lost, so your conversations come back as requests. Messages and requests that have not gone yet are dropped. The people you write to will see that your key changed.'),
      { title: t('people.messages.againTitle', 'Start again?'), confirmLabel: t('people.messages.again', 'Start again'), destructive: true },
    );
    if (!yes) return;
    setBusy(true);
    try {
      onCode(await startAgain());
    } catch (err) {
      fail('useStartAgain', err, 'people.messages.againFailed', 'We could not start again. {detail}');
    } finally {
      setBusy(false);
    }
  };
  return { ask, busy, alertElement };
}
