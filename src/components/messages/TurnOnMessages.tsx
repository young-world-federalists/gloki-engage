import React, { useState } from 'react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
import { turnOn, type TurningOn } from '../../services/messages';
import styles from './Messages.module.scss';

const TurnOnMessages: React.FC<{ onCode: (pending: TurningOn) => void }> = ({ onCode }) => {
  const t = useT();
  const fail = useFailure();
  const [busy, setBusy] = useState(false);

  const start = async () => {
    setBusy(true);
    try {
      onCode(await turnOn());
    } catch (err) {
      fail('TurnOnMessages', err, 'people.messages.turnOnFailed', 'Messages were not turned on. {detail}');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.section}>
      <h2>{t('people.messages.offTitle', 'Messages are off.')}</h2>
      <p className={styles.body}>
        {t('people.messages.offWho', 'People who share a members-only community with you can send you one request. You choose whether to answer.')}
      </p>
      <p className={styles.body}>
        {t('people.messages.offLocked', 'Messages are encrypted on your phone before they are sent. The servers that keep them can\u2019t open them. They can see who writes to whom, when, and about how long a message is.')}
      </p>
      <p className={styles.body}>
        {t('people.messages.offNew', 'The encryption code comes from Matrix, and outside experts checked an earlier version of it in 2022. How Gloki uses it is new, and no outside expert has checked that yet. Don\u2019t send anything that could put someone in danger.')}
      </p>
      <div className={styles.actions}>
        <Button fullWidth loading={busy} onClick={start}>{t('people.messages.turnOn', 'Turn on messages')}</Button>
      </div>
    </div>
  );
};

export default TurnOnMessages;
