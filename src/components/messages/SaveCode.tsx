import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
import type { TurningOn } from '../../services/messages';
import styles from './Messages.module.scss';

/** The code in groups a person can copy down by hand. */
function grouped(code: string): string {
  const parts = code.split(/[\s-]+/).filter(Boolean);
  if (parts.length > 1) return parts.join(' ');
  return code.match(/.{1,4}/g)?.join(' ') ?? code;
}

/** The recovery code itself, selectable, with a Copy button. */
export const CodeBlock: React.FC<{ code: string }> = ({ code }) => {
  const t = useT();
  const fail = useFailure();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch (err) {
      fail('CodeBlock', err, 'people.messages.copyFailed', 'It was not copied. Select the text and copy it yourself. {detail}');
    }
  };
  return (
    <>
      <p className={styles.code} translate="no">{grouped(code)}</p>
      <div className={styles.actions}>
        <Button variant="secondary" onClick={copy}>{t('people.messages.copyCode', 'Copy the code')}</Button>
        <span role="status" className={styles.note}>{copied ? t('people.messages.copied', 'Copied.') : ''}</span>
      </div>
    </>
  );
};

/**
 * What happens to their messages when this browser loses its data. Nothing is
 * chosen for the person: a copy gives the code more power, no copy may lose
 * everything, and only they can weigh that.
 */
const CopyChoice: React.FC<{ value: boolean | null; onChange: (copy: boolean) => void }> = ({ value, onChange }) => {
  const t = useT();
  const name = useId();
  return (
    <fieldset className={styles.choice}>
      <legend>{t('people.messages.copyTitle', 'If this phone or browser loses its data')}</legend>
      <label className={styles.check}>
        <input type="radio" name={name} checked={value === true} onChange={() => onChange(true)} />
        <span>
          <strong>{t('people.messages.copyYes', 'Keep an encrypted copy on my server')}</strong>
          {t('people.messages.copyYesBody', 'My messages come back on a new phone with my code. Someone with my code and my server\u2019s records could read them.')}
        </span>
      </label>
      <label className={styles.check}>
        <input type="radio" name={name} checked={value === false} onChange={() => onChange(false)} />
        <span>
          <strong>{t('people.messages.copyNo', 'Keep no copy')}</strong>
          {t('people.messages.copyNoBody', 'Messages are only on this phone. If its data is cleared, they are gone and my code cannot bring them back.')}
        </span>
      </label>
      <p className={styles.note}>
        {t('people.messages.copyBoth', 'The people you write to choose for their own copy. Messages a phone had not yet read when it lost its data are gone either way.')}
      </p>
    </fieldset>
  );
};

/** Shown once a code is made: nothing is turned on until the person kept it and chose about the copy. */
const SaveCode: React.FC<{ pending: TurningOn; onDone: () => void }> = ({ pending, onDone }) => {
  const t = useT();
  const fail = useFailure();
  const [saved, setSaved] = useState(false);
  const [copy, setCopy] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  // The form that led here is gone: focus moves to this step's heading, once.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const onContinue = () => {
    if (copy === null) return;
    setBusy(true);
    // Called in the click itself: the passkey prompt needs it.
    pending.finish({ copy }).then(onDone, (err: unknown) => {
      setBusy(false);
      fail('SaveCode', err, 'people.messages.turnOnFailed', 'Messages were not turned on. {detail}');
    });
  };

  return (
    <div className={styles.section}>
      <h2 tabIndex={-1} ref={heading}>
        {t('people.messages.saveTitle', 'Save this code')}
      </h2>
      <p className={styles.body}>
        {t('people.messages.saveBody', 'You need it to use messages on a new phone or browser. Gloki can\u2019t get it back for you. Anyone who has this code can write in your name and get your new messages.')}
      </p>
      <CodeBlock code={pending.code} />
      <label className={styles.check}>
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span>{t('people.messages.saved', 'I saved it')}</span>
      </label>
      <CopyChoice value={copy} onChange={setCopy} />
      <div className={styles.actions}>
        <Button fullWidth disabled={!saved || copy === null} loading={busy} onClick={onContinue}>
          {t('people.messages.continue', 'Continue')}
        </Button>
      </div>
    </div>
  );
};

export default SaveCode;
