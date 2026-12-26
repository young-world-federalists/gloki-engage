import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ErrorState, LoadingState } from '../shared';
import PersonName from '../shared/PersonName';
import { useT } from '../../i18n';
import { useAlert } from '../shared/useAlert';
import { useFailure } from '../../hooks/useFailure';
import { useMessages } from '../../hooks/useMessages';
import { forgetHere, listBlocked, onChange, showCode, turnOff } from '../../services/messages';
import { CodeBlock } from './SaveCode';
import { useBlocking } from './useBlocking';
import { usePeerName } from './usePeerName';
import { MESSAGES_PATH } from './paths';
import styles from './Messages.module.scss';

const MessagesSettings: React.FC = () => {
  const t = useT();
  const fail = useFailure();
  const { status, failed, reload } = useMessages();
  const { showConfirm, alertElement } = useAlert();
  const { askUnblock, alertElement: blockingElement } = useBlocking();
  const [code, setCode] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const nameOf = usePeerName(blocked ?? []);
  const [busy, setBusy] = useState(false);

  const loadBlocked = useCallback(
    () =>
      listBlocked().then(setBlocked, (err: unknown) =>
        fail('MessagesSettings', err, 'people.messages.blockedFailed', 'The list of blocked people did not load. {detail}'),
      ),
    [fail],
  );

  const on = status === 'on';
  useEffect(() => {
    if (!on) return;
    void loadBlocked();
    return onChange(() => void loadBlocked());
  }, [on, loadBlocked]);

  const back = <Link className={styles.textLink} to={MESSAGES_PATH}>{t('people.messages.backToMessages', 'Back to messages')}</Link>;
  if (failed || status === 'unreachable') {
    return <ErrorState message={t('people.messages.loadFailed', 'Your messages did not load.')} onRetry={() => reload()} />;
  }
  if (status === 'loading') return <LoadingState />;
  if (!on) return back;

  const reveal = async () => {
    try {
      setCode(await showCode());
    } catch (err) {
      fail('MessagesSettings', err, 'people.messages.codeFailed', 'Your code could not be shown. {detail}');
    }
  };

  const act = async (action: () => Promise<void>, key: string, words: string) => {
    setBusy(true);
    try {
      await action();
      reload();
    } catch (err) {
      fail('MessagesSettings', err, key, words);
    } finally {
      setBusy(false);
    }
  };

  const onForget = async () => {
    const yes = await showConfirm(
      t('people.messages.forgetBody', 'You will need your code to read your messages here again.'),
      { title: t('people.messages.forgetTitle', 'Remove messages from this phone?'), confirmLabel: t('people.messages.remove', 'Remove'), destructive: true },
    );
    if (yes) await act(forgetHere, 'people.messages.forgetFailed', 'Messages were not removed. {detail}');
  };

  const onTurnOff = async () => {
    const yes = await showConfirm(
      t('people.messages.turnOffBody', 'Nobody can send you new messages or requests. What was already sent stays on the servers.'),
      { title: t('people.messages.turnOffTitle', 'Turn off messages?'), confirmLabel: t('people.messages.turnOff', 'Turn off'), destructive: true },
    );
    if (yes) await act(turnOff, 'people.messages.turnOffFailed', 'Messages were not turned off. {detail}');
  };

  return (
    <div className={styles.stack}>
      <section className={styles.section}>
        <h2>{t('people.messages.yourCode', 'Your code')}</h2>
        {code ? (
          <>
            <CodeBlock code={code} />
            <div className={styles.actions}>
              <Button variant="ghost" onClick={() => setCode(null)}>{t('people.messages.hideCode', 'Hide my code')}</Button>
            </div>
          </>
        ) : (
          <div className={styles.actions}>
            <Button variant="secondary" onClick={reveal}>{t('people.messages.showCode', 'Show my code')}</Button>
          </div>
        )}
      </section>
      <section className={styles.section}>
        <h2>{t('people.messages.blockedPeople', 'Blocked people')}</h2>
        {blocked === null && <LoadingState />}
        {blocked?.length === 0 && <p className={styles.note}>{t('people.messages.noneBlocked', 'You have not blocked anyone.')}</p>}
        {!!blocked?.length && (
          <ul className={styles.list}>
            {blocked.map((peer) => (
              <li key={peer} className={styles.row}>
                <PersonName id={peer} name={nameOf(peer)} className={styles.rowName} />
                <Button variant="secondary" onClick={() => void askUnblock(peer, nameOf(peer)).then((done) => { if (done) void loadBlocked(); })}>
                  {t('people.messages.unblock', 'Unblock')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={styles.section}>
        <h2>{t('people.messages.thisPhone', 'This phone')}</h2>
        <div className={styles.actions}>
          <Button variant="secondary" disabled={busy} onClick={onForget}>{t('people.messages.forget', 'Remove messages from this phone')}</Button>
          <Button variant="destructive" disabled={busy} onClick={onTurnOff}>{t('people.messages.turnOffAll', 'Turn off messages')}</Button>
        </div>
      </section>
      {back}
      {alertElement}
      {blockingElement}
    </div>
  );
};

export default MessagesSettings;
