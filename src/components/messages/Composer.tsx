import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../shared';
import { useT } from '../../i18n';
import { useDraft } from '../../hooks/useDraft';
import { isBlank } from '../../utils/plainText';
import { useAppSelector } from '../../store/hooks';
import { useFailure } from '../../hooks/useFailure';
import { send } from '../../services/messages';
import { MAX_MESSAGE_CHARS } from '../../services/messages/types';
import CharCount from './CharCount';
import { afterSent, keepUnsent } from './unsentText';
import styles from './Messages.module.scss';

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

/**
 * Where a browser cannot grow the box with its text by itself (`field-sizing`:
 * iPhones before iOS 26.2), this does. Its CSS keeps the tallest it gets.
 */
function growWithText(box: HTMLTextAreaElement | null): void {
  if (!box || CSS.supports('field-sizing', 'content')) return;
  box.style.height = 'auto';
  box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
}

/** Room for a toast of a few lines, in px. */
const TOAST_ROOM = 180;

/** How far above the bottom of the window the form reaches is `--gloki-composer`: a toast shows above it (Toast.module.scss). */
function useRoomForToast(form: React.RefObject<HTMLFormElement | null>, keyboard: number): void {
  useLayoutEffect(() => {
    const el = form.current;
    if (!el) return undefined;
    const root = document.documentElement.style;
    const measure = () => {
      // In a short conversation the form rests higher up, by `gap`.
      const bottom = parseFloat(getComputedStyle(el).bottom) || 0;
      const box = el.getBoundingClientRect();
      const gap = Math.max(0, Math.round(window.innerHeight - bottom - box.bottom));
      // With that much free room under it, a toast does not reach it.
      if (gap > TOAST_ROOM) root.removeProperty('--gloki-composer');
      else {
        const foot = keyboard > 0 ? `${keyboard}px` : 'var(--gloki-bar-shown, var(--gloki-bar-height, 0px))';
        root.setProperty('--gloki-composer', `calc(${el.offsetHeight + gap}px + ${foot})`);
      }
    };
    measure();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    // The conversation above it growing moves it too.
    if (el.parentElement) observer?.observe(el.parentElement);
    window.addEventListener('resize', measure);
    document.addEventListener('scroll', measure, { capture: true, passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      document.removeEventListener('scroll', measure, { capture: true });
      root.removeProperty('--gloki-composer');
    };
  }, [form, keyboard]);
}

/** The box under a conversation. Enter makes a new line; only the button sends. */
const Composer: React.FC<{ peer: string; name: string; onSent: () => void }> = ({ peer, name, onSent }) => {
  const t = useT();
  const fail = useFailure();
  const me = useAppSelector((s) => s.user.publicKey) ?? '';
  // Per reader: the next person to sign in on this tab does not see it.
  const form = `dm.${me}`;
  const draft = useDraft<string>(form, peer, '');
  const [focused, setFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const formBox = useRef<HTMLFormElement>(null);
  const id = useId();
  const keyboard = useKeyboardHeight(focused);
  useLayoutEffect(() => growWithText(box.current), [draft.value]);
  useRoomForToast(formBox, keyboard);

  const length = [...draft.value].length;
  const over = length > MAX_MESSAGE_CHARS;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const written = draft.value;
    const text = written.trim();
    if (isBlank(text) || over || sending) return;
    setSending(true);
    try {
      await send(peer, text);
      // The box stays open meanwhile: what was typed since is the next message.
      keepUnsent(form, peer, written);
      draft.setValue((now) => afterSent(now, written));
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
      ref={formBox}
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
          aria-describedby={`${id}-count`}
        />
        <Button type="submit" disabled={isBlank(draft.value) || over} loading={sending}>
          {t('people.messages.send', 'Send')}
        </Button>
      </div>
      <CharCount id={`${id}-count`} length={length} max={MAX_MESSAGE_CHARS} />
    </form>
  );
};

export default Composer;
