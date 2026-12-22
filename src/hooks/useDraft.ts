// A form's text that survives (PLAN.md 5.1, W0-4): kept in this tab under
// `gloki.draft.{issueId}.{form}` (services/drafts.ts) on every change, back
// after a remount or a reload in the same tab, forgotten once the form
// succeeds. Closing a form that holds text asks first (DiscardDraftDialog).
import { useCallback, useEffect, useRef, useState } from 'react';
import { clearDraft, hasText, readDraft, writeDraft } from '../services/drafts';
import type { DiscardDraftDialogProps } from '../components/shared/DiscardDraftDialog';

export interface Draft<T> {
  value: T;
  /** Sets the form's value; it is kept in the tab right after. */
  setValue: (next: T | ((was: T) => T)) => void;
  /** After the form succeeded: forget the text, here and in the tab. */
  clear: () => void;
  /** Whether anything was written (a non-blank string anywhere in the value). */
  hasText: boolean;
  /** Use instead of closing the form: closes at once if nothing was written, else asks. */
  requestClose: (close: () => void) => void;
  /** Spread on `<DiscardDraftDialog {...draft.discardDialog} />`. */
  discardDialog: DiscardDraftDialogProps;
}

/**
 * The draft of one form of one issue (`form`: a short name such as 'cause' or
 * 'solution'). `initial` is the empty form; a kept draft replaces it on mount.
 */
export function useDraft<T>(issueId: string, form: string, initial: T): Draft<T> {
  const [held, setHeld] = useState<{ key: string; value: T }>(() => ({
    key: `${issueId} ${form}`,
    value: readDraft<T>(issueId, form) ?? initial,
  }));
  // Another issue or form (the same screen reused): its own draft.
  const key = `${issueId} ${form}`;
  let current = held;
  if (held.key !== key) {
    current = { key, value: readDraft<T>(issueId, form) ?? initial };
    setHeld(current);
  }
  const value = current.value;

  const setValue = useCallback(
    (next: T | ((was: T) => T)) => {
      setHeld((was) => ({
        key: `${issueId} ${form}`,
        value: typeof next === 'function' ? (next as (was: T) => T)(was.value) : next,
      }));
    },
    [issueId, form],
  );
  // Kept in the tab after each change (a value with no words is forgotten instead).
  useEffect(() => {
    writeDraft(issueId, form, value);
  }, [issueId, form, value]);

  const initialNow = useRef(initial);
  useEffect(() => {
    initialNow.current = initial;
  });
  const clear = useCallback(() => {
    clearDraft(issueId, form);
    setHeld({ key: `${issueId} ${form}`, value: initialNow.current });
  }, [issueId, form]);

  const [closing, setClosing] = useState<(() => void) | null>(null);
  const written = hasText(value);
  const requestClose = useCallback(
    (close: () => void) => {
      if (written) setClosing(() => close);
      else close();
    },
    [written],
  );

  const discardDialog: DiscardDraftDialogProps = {
    open: closing !== null,
    onKeep: () => setClosing(null),
    onDiscard: () => {
      const close = closing;
      setClosing(null);
      clear();
      // After the dialog has closed and given the focus back to the form, the form closes.
      if (close) setTimeout(close, 0);
    },
  };

  return { value, setValue, clear, hasText: written, requestClose, discardDialog };
}
