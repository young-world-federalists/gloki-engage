import React, { useId, useState } from 'react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
import { openWithCode, type TurningOn } from '../../services/messages';
import { focusMainOnLeave } from '../../utils/focusMain';
import { useStartAgain } from './useStartAgain';
import styles from './Messages.module.scss';

interface CodeEntryProps {
  onOpened: () => void;
  onCode: (pending: TurningOn) => void;
}

const CodeEntry: React.FC<CodeEntryProps> = ({ onOpened, onCode }) => {
  const t = useT();
  const fail = useFailure();
  const again = useStartAgain(onCode);
  const [code, setCode] = useState('');
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = useId();

  const open = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setWrong(false);
    try {
      await openWithCode(code.trim());
      onOpened();
    } catch (err) {
      if ((err as { code?: string }).code === 'bad-code') setWrong(true);
      else fail('CodeEntry', err, 'people.messages.openFailed', 'Your messages did not open. {detail}');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={styles.section} onSubmit={open} ref={focusMainOnLeave}>
      <label className={styles.body} htmlFor={id}>
        {t('people.messages.enterCode', 'Enter your code to use messages here. Another phone or browser that has them then stops getting new ones.')}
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
        <Button type="submit" disabled={!code.trim()} loading={busy}>
          {t('people.messages.open', 'Open my messages')}
        </Button>
        <Button variant="ghost" loading={again.busy} onClick={() => void again.ask()}>
          {t('people.messages.lost', 'I lost my code')}
        </Button>
      </div>
      {again.alertElement}
    </form>
  );
};

export default CodeEntry;
