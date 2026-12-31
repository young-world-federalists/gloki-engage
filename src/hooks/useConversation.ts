import { useCallback, useEffect, useRef, useState } from 'react';
import { askAgain, onChange, peekConversation, readConversation, type ConversationView } from '../services/messages';
import { withWaiting } from '../services/messages/rules';

/** How many more lines "Earlier messages" asks for. */
const STEP = 50;
/** After this long without the servers' answer, a page shows what the browser holds. */
export const PEEK_AFTER_MS = 700;

/** One conversation with `peer`, read again when something changes. */
export function useConversation(peer: string): {
  view: ConversationView | null;
  loading: boolean;
  failed: boolean;
  reload: () => void;
  /** `reload` from a click: a server that did not answer is asked once more. */
  tryAgain: () => void;
  loadEarlier: () => void;
} {
  const [loaded, setLoaded] = useState<{ peer: string; view: ConversationView | null; failed: boolean }>({
    peer: '',
    view: null,
    failed: false,
  });
  const [loading, setLoading] = useState(true);
  const earlier = useRef({ peer: '', count: 0 });
  const turn = useRef(0);

  const reload = useCallback(() => {
    const mine = ++turn.current;
    if (earlier.current.peer !== peer) earlier.current = { peer, count: 0 };
    let read = false;
    const peek = async (after: number) => {
      if (after) await new Promise((done) => setTimeout(done, after));
      if (read || mine !== turn.current) return;
      const now = await peekConversation(peer);
      if (!now || read || mine !== turn.current) return;
      setLoaded((before) => {
        const view = before.peer === peer ? before.view : null;
        // On screen already: what was just sent shows at once. Else, after a while: what this browser holds.
        if (view) return { ...before, view: withWaiting(view, now) };
        return after ? { peer, view: now, failed: false } : before;
      });
    };
    void peek(0).then(() => peek(PEEK_AFTER_MS)).catch(() => undefined);
    void readConversation(peer, { earlier: earlier.current.count })
      .then((view) => {
        read = true;
        if (mine === turn.current) setLoaded({ peer, view, failed: false });
      })
      .catch(() => {
        if (mine === turn.current) setLoaded((before) => ({ peer, view: before.peer === peer ? before.view : null, failed: true }));
      })
      .finally(() => {
        read = true;
        if (mine === turn.current) setLoading(false);
      });
  }, [peer]);

  const loadEarlier = useCallback(() => {
    earlier.current = { peer, count: earlier.current.count + STEP };
    reload();
  }, [peer, reload]);

  const tryAgain = useCallback(() => {
    askAgain(peer);
    reload();
  }, [peer, reload]);

  useEffect(() => {
    reload();
    const off = onChange(reload);
    return () => {
      off();
      turn.current += 1;
    };
  }, [reload]);

  // Another person's lines are never shown under this one's name while the new ones are read.
  const current = loaded.peer === peer;
  return {
    view: current ? loaded.view : null,
    loading: loading || !current,
    failed: current && loaded.failed,
    reload,
    tryAgain,
    loadEarlier,
  };
}
