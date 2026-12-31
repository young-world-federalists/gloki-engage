import React, { useCallback, useEffect, useState } from 'react';
import { Banner, Button } from '../shared';
import { useI18n } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
import {
  deviceNotice, dismissNotices, onChange, openHere, type DeviceNotice, type TurningOn,
} from '../../services/messages';
import { useStartAgain } from './useStartAgain';
import { formatDateTime } from '../../utils/formatDateTime';
import { focusMainOnLeave } from '../../utils/focusMain';
import styles from './Messages.module.scss';

function useDeviceNotice(): DeviceNotice | null {
  const [notice, setNotice] = useState<DeviceNotice | null>(null);
  const load = useCallback(() => void deviceNotice().then(setNotice, () => undefined), []);
  useEffect(() => {
    load();
    return onChange(load);
  }, [load]);
  return notice;
}

/** In place of the list, where another device of this person reads their messages. */
export const ElsewhereNotice: React.FC<{ onCode: (pending: TurningOn) => void; onOpened: () => void }> = ({ onCode, onOpened }) => {
  const { t, locale } = useI18n();
  const fail = useFailure();
  const notice = useDeviceNotice();
  const again = useStartAgain(onCode);
  const [busy, setBusy] = useState(false);

  const here = async () => {
    setBusy(true);
    try {
      await openHere();
      onOpened();
    } catch (err) {
      fail('ElsewhereNotice', err, 'people.messages.openFailed', 'Your messages did not open. {detail}');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.section} ref={focusMainOnLeave}>
      <h2>{t('people.messages.elsewhereTitle', 'Your messages are open on another device')}</h2>
      <p className={styles.body}>
        {notice?.elsewhereSince
          ? t('people.messages.elsewhereSince', 'Since {date}. One device at a time gets your messages.', { date: formatDateTime(notice.elsewhereSince, locale) })
          : t('people.messages.elsewhereBody', 'One device at a time gets your messages.')}
      </p>
      <p className={styles.body}>{t('people.messages.notYou', 'If that was not you, start again with a new code.')}</p>
      <div className={styles.actions}>
        <Button loading={busy} onClick={() => void here()}>{t('people.messages.useHere', 'Use them here')}</Button>
        <Button variant="ghost" loading={again.busy} onClick={() => void again.ask()}>{t('people.messages.again', 'Start again')}</Button>
      </div>
      {again.alertElement}
    </div>
  );
};

/** Above the list: another device used the messages, or what came back from the copy. */
const DeviceNotices: React.FC<{ onCode: (pending: TurningOn) => void }> = ({ onCode }) => {
  const { t, locale } = useI18n();
  const notice = useDeviceNotice();
  const again = useStartAgain(onCode);
  if (!notice || (!notice.alarm && !notice.restored && !notice.copyWaits)) return null;
  const { restored } = notice;
  const date = restored?.until ? formatDateTime(restored.until, locale) : '';
  return (
    <>
      {notice.alarm && (
        <Banner tone="warning">
          <p className={styles.body}>
            {t('people.messages.usedElsewhere', 'Another device used your messages for a time. If that was not you, start again with a new code.')}
          </p>
          <div className={styles.actions} ref={focusMainOnLeave}>
            <Button variant="secondary" loading={again.busy} onClick={() => void again.ask()}>{t('people.messages.again', 'Start again')}</Button>
            <Button variant="ghost" onClick={() => void dismissNotices()}>{t('people.messages.wasMe', 'It was me')}</Button>
          </div>
        </Banner>
      )}
      {notice.copyWaits && (
        <Banner tone="warning">
          <p className={styles.body}>{t('people.messages.copyWaits', 'Your copy can\u2019t be reached right now. Gloki tries again each time you open your messages.')}</p>
        </Banner>
      )}
      {!notice.alarm && restored && (
        <Banner tone={restored.whole ? 'info' : 'warning'}>
          <p className={styles.body}>
            {!date && t('people.messages.restoredNone', 'Your copy has no messages in it yet.')}
            {date && restored.whole && t('people.messages.restored', 'Your messages up to {date} are back from your copy.', { date })}
            {date && !restored.whole && t('people.messages.restoredPart', 'Your messages up to {date} are back. The rest of your copy could not be read.', { date })}
          </p>
          <div className={styles.actions} ref={focusMainOnLeave}>
            <Button variant="ghost" onClick={() => void dismissNotices()}>{t('people.messages.ok', 'OK')}</Button>
          </div>
        </Banner>
      )}
      {again.alertElement}
    </>
  );
};

export default DeviceNotices;
