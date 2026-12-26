import React, { useId, useState } from 'react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { useAlert } from '../shared/useAlert';
import { useFailure } from '../../hooks/useFailure';
import { openWithCode, startAgain } from '../../services/messages';
import type { PendingCode } from './SaveCode';
import styles from './Messages.module.scss';

interface CodeEntryProps {
  onOpened: () => void;
  onCode: (pending: PendingCode) => void;
}

const CodeEntry: React.FC<CodeEntryProps> = ({ onOpened, onCode }) => {
  const t = useT();
  const fail = useFailure();
  const { showConfirm, alertElement } = useAlert();
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState<'open' | 'again' | null>(null);
  const id = useId();

  const open = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy('open');
    setWrong(false);
    try {
      await openWithCode(code.trim());
      onOpened();
    } catch (err) {
      if ((err as { code?: string }).code === 'bad-code') setWrong(true);
      else fail('CodeEntry', err, 'people.messages.openFailed', 'Your messages did not open. {detail}');
    } finally {
      setBusy(null);
    }
  };

  const lost = async () => {
    const yes = await showConfirm(
      t('people.messages.againBody', 'Your old messages can\u2019t be opened. Your block list is lost, so your conversations come back as requests. Messages and requests that have not gone yet are dropped. The people you write to will see that your key changed.'),
      { title: t('people.messages.againTitle', 'Start again?'), confirmLabel: t('people.messages.again', 'Start again'), destructive: true },
    );
    if (!yes) return;
    setBusy('again');
    try {
      onCode(await startAgain());
    } catch (err) {
      fail('CodeEntry', err, 'people.messages.againFailed', 'We could not start again. {detail}');
    } finally {
      setBusy(null);
    }
  };

  return (
    <form className={styles.section} onSubmit={open}>
      <label className={styles.body} htmlFor={id}>
        {t('people.messages.enterCode', 'Enter your code to read your messages here.')}
      </label>
      <textarea
        id={id}
        className={styles.field}
        rows={3}
        value={code}
        onChange={(e) => { setCode(e.target.value); setWrong(false); }}
        autoCapitalize="none"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${id}-wrong` : undefined}
      />
      {wrong && (
        <p id={`${id}-wrong`} role="alert" className={`${styles.note} ${styles.over}`}>
          {t('people.messages.badCode', 'That code does not open these messages. Check it and try again.')}
        </p>
      )}
      <div className={styles.actions}>
        <Button type="submit" disabled={!code.trim()} loading={busy === 'open'}>
          {t('people.messages.open', 'Open my messages')}
        </Button>
        <Button variant="ghost" loading={busy === 'again'} onClick={lost}>
          {t('people.messages.lost', 'I lost my code')}
        </Button>
      </div>
      {alertElement}
    </form>
  );
};

export default CodeEntry;
