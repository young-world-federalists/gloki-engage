import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { useT } from '../../i18n';
import { ToastContext, type ToastOptions, type ToastTone } from './useToast';
import styles from './Toast.module.scss';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

const MAX_STACK = 3;
const DEFAULT_DURATION = 4000;
// An error needs reading and often a second look: it stays twice as long.
const ERROR_DURATION = 8000;

const TONE_ICON: Record<ToastTone, React.ReactNode> = {
  info: <Info size={18} aria-hidden />,
  success: <CheckCircle2 size={18} aria-hidden />,
  error: <AlertCircle size={18} aria-hidden />,
};

/**
 * The app's ONE transient-message live region (S36, spec §3.2). Mount once in
 * App.tsx. Two stacks that are always in the DOM (so a new toast is announced):
 * a polite `role="status"` one, and since 21 Dec 2026 a `role="alert"` one for
 * errors. At most three toasts in all, 4 s auto-dismiss (8 s for an error), a
 * 44px dismiss control per toast, Escape inside the region dismisses all. Sits
 * above the StageFooter and below the modal layer; a scrolling page gets room at
 * its end while a toast shows, so nothing stays covered.
 */
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const t = useT();
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const show = useCallback(
    ({ message, tone = 'info', durationMs }: ToastOptions) => {
      const id = nextId.current++;
      const stayMs = durationMs ?? (tone === 'error' ? ERROR_DURATION : DEFAULT_DURATION);
      setItems((prev) => {
        const next = [...prev, { id, message, tone }];
        // Oldest falls off the stack; its timer is cleared to avoid a stray removal.
        while (next.length > MAX_STACK) {
          const dropped = next.shift();
          if (dropped) {
            const timer = timers.current.get(dropped.id);
            if (timer) clearTimeout(timer);
            timers.current.delete(dropped.id);
          }
        }
        return next;
      });
      timers.current.set(id, setTimeout(() => dismiss(id), stayMs));
    },
    [dismiss],
  );

  // Clear every pending timer on unmount.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  // A toast lies over the bottom of the page. While one shows on a page that
  // scrolls, the page gets that much more room at its end (index.scss reads
  // --gloki-toast-room), so the last control can be scrolled clear of it, and a
  // control reached by Tab stops above it.
  const regionRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rootStyle = document.documentElement.style;
    const region = regionRef.current;
    const scrolls =
      document.body.scrollHeight > document.body.clientHeight + 1 ||
      document.documentElement.scrollHeight > window.innerHeight + 1;
    if (items.length > 0 && region && (scrolls || rootStyle.getPropertyValue('--gloki-toast-room'))) {
      rootStyle.setProperty('--gloki-toast-room', `${region.offsetHeight + 8}px`);
    } else {
      rootStyle.removeProperty('--gloki-toast-room');
    }
  }, [items]);
  useEffect(
    () => () => {
      document.documentElement.style.removeProperty('--gloki-toast-room');
    },
    [],
  );

  const api = useMemo(() => ({ show }), [show]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') items.forEach((i) => dismiss(i.id));
  };

  const renderToast = (item: ToastItem) => (
    <div key={item.id} className={clsx(styles.toast, styles[item.tone])}>
      <span className={styles.icon}>{TONE_ICON[item.tone]}</span>
      <span className={styles.message}>{item.message}</span>
      <button
        type="button"
        className={styles.dismiss}
        onClick={() => dismiss(item.id)}
        aria-label={t('common.dismiss', 'Dismiss')}
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* The key handler only serves the dismiss buttons inside. */}
      <div ref={regionRef} className={styles.region} onKeyDown={handleKeyDown}>
        <div className={styles.stack} role="status" aria-live="polite">
          {items.filter((i) => i.tone !== 'error').map(renderToast)}
        </div>
        <div className={styles.stack} role="alert">
          {items.filter((i) => i.tone === 'error').map(renderToast)}
        </div>
      </div>
    </ToastContext.Provider>
  );
};
