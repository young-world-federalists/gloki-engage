import { useCallback, useEffect, useRef, useState } from 'react';
import { onChange, readConversation, type ConversationView } from '../services/messages';

/** How many more lines "Earlier messages" asks for. */
const STEP = 50;

/** One conversation with `peer`, read again when something changes. */
export function useConversation(peer: string): {
  view: ConversationView | null;
  loading: boolean;
  failed: boolean;
  reload: () => void;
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
    void readConversation(peer, { earlier: earlier.current.count })
      .then((view) => {
        if (mine === turn.current) setLoaded({ peer, view, failed: false });
      })
      .catch(() => {
        if (mine === turn.current) setLoaded((before) => ({ peer, view: before.peer === peer ? before.view : null, failed: true }));
      })
      .finally(() => {
        if (mine === turn.current) setLoading(false);
      });
  }, [peer]);

  const loadEarlier = useCallback(() => {
    earlier.current = { peer, count: earlier.current.count + STEP };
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
    loadEarlier,
  };
}
