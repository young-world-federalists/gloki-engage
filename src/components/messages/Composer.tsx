import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { useDraft } from '../../hooks/useDraft';
import { useAppSelector } from '../../store/hooks';
import { useFailure } from '../../hooks/useFailure';
import { send } from '../../services/messages';
import { MAX_MESSAGE_CHARS } from '../../services/messages/types';
import styles from './Messages.module.scss';

/** How close to the limit the count appears. */
export const COUNT_FROM = 100;

/** How much of the window the keyboard covers, while the box has the focus. */
function useKeyboardHeight(focused: boolean): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!focused || !viewport) return;
    const measure = () => {
      // A pinch zoom also shrinks the visual viewport: that is not a keyboard.
      const covered = viewport.scale > 1.01 ? 0 : window.innerHeight - viewport.height - viewport.offsetTop;
      setHeight(Math.max(0, Math.round(covered)));
    };
    measure();
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
      setHeight(0);
    };
  }, [focused]);
  return height;
}

/** The box under a conversation. Enter makes a new line; only the button sends. */
const Composer: React.FC<{ peer: string; name: string; onSent: () => void }> = ({ peer, name, onSent }) => {
  const t = useT();
  const fail = useFailure();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  // Per reader: the next person to sign in on this tab does not see it.
  const draft = useDraft<string>(`dm.${me}`, peer, '');
  const [focused, setFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const keyboard = useKeyboardHeight(focused);

  const length = [...draft.value].length;
  const near = length > MAX_MESSAGE_CHARS - COUNT_FROM;
  const over = length > MAX_MESSAGE_CHARS;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.value.trim();
    if (!text || over || sending) return;
    setSending(true);
    try {
      await send(peer, text);
      draft.clear();
      onSent();
      box.current?.focus();
    } catch (err) {
      fail('Composer', err, 'people.messages.sendFailed', 'Your message was not sent. Your text is still here. {detail}');
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      className={styles.composer}
      onSubmit={submit}
      style={keyboard > 0 ? ({ '--dm-bottom': `${keyboard}px` } as React.CSSProperties) : undefined}
    >
      <label className={styles.hidden} htmlFor={id}>
        {t('people.messages.messageTo', 'Message to {name}', { name })}
      </label>
      <div className={styles.composerRow}>
        <textarea
          id={id}
          ref={box}
          className={styles.composerText}
          rows={1}
          value={draft.value}
          placeholder={t('people.messages.messageTo', 'Message to {name}', { name })}
          onChange={(e) => draft.setValue(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          aria-invalid={over || undefined}
        />
        <Button type="submit" disabled={!draft.value.trim() || over} loading={sending}>
          {t('people.messages.send', 'Send')}
        </Button>
      </div>
      {near && (
        <span className={`${styles.meta} ${over ? styles.over : ''}`} role="status">
          {t('people.messages.count', '{n} of {max} characters', { n: length, max: MAX_MESSAGE_CHARS })}
        </span>
      )}
    </form>
  );
};

export default Composer;
