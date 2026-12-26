import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { useFailure } from '../../hooks/useFailure';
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

export interface PendingCode {
  code: string;
  finish: () => Promise<void>;
}

/** Shown once a code is made: nothing is turned on until the person says they kept it. */
const SaveCode: React.FC<{ pending: PendingCode; onDone: () => void }> = ({ pending, onDone }) => {
  const t = useT();
  const fail = useFailure();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  // The form that led here is gone: focus moves to this step's heading, once.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const onContinue = () => {
    setBusy(true);
    // Called in the click itself: the passkey prompt needs it.
    pending.finish().then(onDone, (err: unknown) => {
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
        {t('people.messages.saveBody', 'You need it to read your messages on a new phone or browser. Gloki can\u2019t get it back for you. Anyone who has this code may be able to read your messages.')}
      </p>
      <CodeBlock code={pending.code} />
      <label className={styles.check}>
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        <span>{t('people.messages.saved', 'I saved it')}</span>
      </label>
      <div className={styles.actions}>
        <Button fullWidth disabled={!saved} loading={busy} onClick={onContinue}>
          {t('people.messages.continue', 'Continue')}
        </Button>
      </div>
    </div>
  );
};

export default SaveCode;
