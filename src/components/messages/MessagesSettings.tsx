import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, ErrorState, LoadingState } from '../shared';
import PersonName from '../shared/PersonName';
import { useT } from '../../i18n';
import { useAlert } from '../shared/useAlert';
import { useFailure } from '../../hooks/useFailure';
import { useMessages } from '../../hooks/useMessages';
import { deviceNotice, forgetHere, listBlocked, onChange, setCopy, showCode, turnOff, type DeviceNotice, type TurningOn } from '../../services/messages';
import SaveCode, { CodeBlock } from './SaveCode';
import { focusMainOnLeave } from '../../utils/focusMain';
import { useStartAgain } from './useStartAgain';
import { useHeldHere } from './useHeldHere';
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
  const [copy, setCopyShown] = useState<DeviceNotice['copy'] | null>(null);
  const [copyWaits, setCopyWaits] = useState(false);
  const [pending, setPending] = useState<TurningOn | null>(null);
  const again = useStartAgain(setPending);
  const held = useHeldHere(status);

  // "Show my code" and "Hide my code" take each other's place: the focus goes with them.
  const codeButton = useRef<HTMLButtonElement>(null);
  const swapped = useRef(false);
  const swapCode = (next: string | null) => {
    swapped.current = true;
    setCode(next);
  };
  useEffect(() => {
    if (!swapped.current) return;
    swapped.current = false;
    codeButton.current?.focus({ preventScroll: true });
  }, [code]);

  const loadBlocked = useCallback(
    () =>
      listBlocked().then(setBlocked, (err: unknown) =>
        fail('MessagesSettings', err, 'people.messages.blockedFailed', 'The list of blocked people did not load. {detail}'),
      ),
    [fail],
  );

  const on = status === 'on';
  // Where another device reads them now, the copy still decides what removing them here means.
  const copyKnown = on || status === 'elsewhere';
  useEffect(() => {
    if (!copyKnown) return;
    const load = () => {
      if (on) void loadBlocked();
      deviceNotice().then((n) => {
        setCopyShown(n.copy);
        setCopyWaits(n.copyWaits);
      }, () => undefined);
    };
    load();
    return onChange(load);
  }, [on, copyKnown, loadBlocked]);

  const back = <Link className={styles.textLink} to={MESSAGES_PATH}>{t('people.messages.backToMessages', 'Back to messages')}</Link>;
  if (pending) return <SaveCode pending={pending} onDone={() => { setPending(null); setCode(null); reload(); }} />;
  if (failed || status === 'unreachable') {
    return <ErrorState message={t('people.messages.loadFailed', 'Your messages did not load.')} onRetry={() => reload()} />;
  }
  if (status === 'loading') return <LoadingState />;

  const reveal = async () => {
    try {
      swapCode(await showCode());
    } catch (err) {
      fail('MessagesSettings', err, 'people.messages.codeFailed', 'Your code could not be shown. {detail}');
    }
  };

  const act = async (action: () => Promise<void>, key: string, words: string) => {
    if (busy) return;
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
    // Off, or under a code given up since: nothing opens the copy after this.
    const forGood = status === 'off' || status === 'needs-code';
    const yes = await showConfirm(
      forGood
        ? t('people.messages.forgetBodyOff', 'The messages on this phone will be gone for good. If you kept a copy, it can\u2019t be opened after this.')
        : copy === 'on' || copy === 'stopped'
          ? t('people.messages.forgetBody', 'You will need your code to use messages here again. Only what is in your copy comes back with it.')
          : t('people.messages.forgetBodyNoCopy', 'You keep no copy, so the messages on this phone are gone for good. You will need your code to use messages here again.'),
      { title: t('people.messages.forgetTitle', 'Remove messages from this phone?'), confirmLabel: t('people.messages.remove', 'Remove'), destructive: true },
    );
    if (yes) await act(forgetHere, 'people.messages.forgetFailed', 'Messages were not removed. {detail}');
  };

  const onCopy = async () => {
    if (copy === 'on') {
      const yes = await showConfirm(
        t('people.messages.copyStopBody', 'New messages stay on this phone only. What is already in the copy stays in the records of your server, encrypted with your code.'),
        { title: t('people.messages.copyStopTitle', 'Stop the copy?'), confirmLabel: t('people.messages.copyStop', 'Stop the copy') },
      );
      if (!yes) return;
    }
    await act(() => setCopy(copy !== 'on'), 'people.messages.copyFailed', 'That was not changed. {detail}');
  };

  const onTurnOff = async () => {
    const yes = await showConfirm(
      t('people.messages.turnOffBody', 'Nobody can send you new messages or requests. What was already sent stays on the servers. If you turn messages on again on a new phone, you get a new code, and your copy can\u2019t be opened there.'),
      { title: t('people.messages.turnOffTitle', 'Turn off messages?'), confirmLabel: t('people.messages.turnOff', 'Turn off'), destructive: true },
    );
    if (yes) await act(turnOff, 'people.messages.turnOffFailed', 'Messages were not turned off. {detail}');
  };

  const forget = (
    <Button variant="secondary" aria-disabled={busy || undefined} onClick={() => { if (!busy) void onForget(); }}>
      {t('people.messages.forget', 'Remove messages from this phone')}
    </Button>
  );
  if (!on) {
    return (
      <div className={styles.stack}>
        {held && (
          <section className={styles.section} ref={focusMainOnLeave}>
            <h2>{t('people.messages.thisPhone', 'This phone')}</h2>
            <div className={styles.actions}>{forget}</div>
          </section>
        )}
        {back}
        {alertElement}
      </div>
    );
  }

  return (
    <div className={styles.stack}>
      <section className={styles.section}>
        <h2>{t('people.messages.yourCode', 'Your code')}</h2>
        {code ? (
          <>
            <CodeBlock code={code} />
            <div className={styles.actions}>
              <Button ref={codeButton} variant="ghost" onClick={() => swapCode(null)}>{t('people.messages.hideCode', 'Hide my code')}</Button>
            </div>
          </>
        ) : (
          <div className={styles.actions}>
            <Button ref={codeButton} variant="secondary" onClick={reveal}>{t('people.messages.showCode', 'Show my code')}</Button>
            <Button variant="ghost" loading={again.busy} onClick={() => void again.ask()}>{t('people.messages.newCode', 'Get a new code')}</Button>
          </div>
        )}
      </section>
      {copy !== null && (
        <section className={styles.section}>
          <h2>{t('people.messages.copyTitle', 'If this phone or browser loses its data')}</h2>
          <p className={styles.body}>
            {!copyWaits && copy === 'on' && t('people.messages.copyOn', 'You keep an encrypted copy on your server. Your messages come back on a new phone with your code. Someone with your code and access to your server could read them.')}
            {!copyWaits && copy === 'stopped' && t('people.messages.copyStopped', 'New messages are not copied. What was copied before can still come back with your code.')}
            {copyWaits && t('people.messages.copyWaits', 'Your copy can\u2019t be reached right now. Gloki tries again each time you open your messages.')}
            {!copyWaits && copy === 'none' && t('people.messages.copyOff', 'You keep no copy. If this phone\u2019s data is cleared, your messages are gone and your code cannot bring them back.')}
          </p>
          <p className={styles.note}>
            {t('people.messages.copyBoth', 'The people you write to choose for their own copy. Messages a phone had not yet read when it lost its data are gone either way.')}
          </p>
          {!copyWaits && (
            <div className={styles.actions}>
              <Button variant="secondary" disabled={busy} onClick={() => void onCopy()}>
                {copy === 'on' ? t('people.messages.copyStop', 'Stop the copy') : t('people.messages.copyYes', 'Keep an encrypted copy on my server')}
              </Button>
            </div>
          )}
        </section>
      )}
      <section className={styles.section}>
        <h2>{t('people.messages.blockedPeople', 'Blocked people')}</h2>
        {blocked === null && <LoadingState />}
        {blocked?.length === 0 && <p className={styles.note}>{t('people.messages.noneBlocked', 'You have not blocked anyone.')}</p>}
        {!!blocked?.length && (
          <ul className={styles.list}>
            {blocked.map((peer) => (
              <li key={peer} className={styles.row} ref={focusMainOnLeave}>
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
        <div className={styles.actions} ref={focusMainOnLeave}>{forget}</div>
      </section>
      <section className={styles.section}>
        <h2>{t('people.messages.allDevices', 'On all your devices')}</h2>
        <div className={styles.actions}>
          <Button variant="destructive" aria-disabled={busy || undefined} onClick={() => { if (!busy) void onTurnOff(); }}>{t('people.messages.turnOffAll', 'Turn off messages')}</Button>
        </div>
      </section>
      {back}
      {alertElement}
      {again.alertElement}
      {blockingElement}
    </div>
  );
};

export default MessagesSettings;
