import { useCallback, useEffect, useRef, useState } from 'react';
import {
  listConversations,
  listRequests,
  onChange,
  status as readStatus,
  type ConversationSummary,
  type MessageRequest,
  type MessagesStatus,
} from '../services/messages';

interface Loaded {
  status: MessagesStatus;
  requests: MessageRequest[];
  conversations: ConversationSummary[];
  failed: boolean;
}

const START: Loaded = { status: 'loading', requests: [], conversations: [], failed: false };

/** The Messages page: whether messages are on, the requests and the conversations. */
export function useMessages(): Loaded & { loading: boolean; reload: () => void } {
  const [loaded, setLoaded] = useState<Loaded>(START);
  const [loading, setLoading] = useState(true);
  // Only the newest read is shown: an older one may answer later.
  const turn = useRef(0);

  const reload = useCallback(() => {
    const mine = ++turn.current;
    const read = async (): Promise<Loaded> => {
      const status = await readStatus();
      if (status !== 'on') return { ...START, status, failed: status === 'unreachable' };
      const requests = await listRequests();
      const conversations = await listConversations();
      return { status, requests, conversations, failed: false };
    };
    void read()
      .then((next) => {
        if (mine !== turn.current) return;
        // Their own node did not answer: a list already shown stays, as after any failed read.
        setLoaded((before) => (next.status === 'unreachable' && before.status === 'on' ? { ...before, failed: true } : next));
      })
      // What was shown before stays, with the failure said.
      .catch(() => {
        if (mine === turn.current) setLoaded((before) => ({ ...before, failed: true }));
      })
      .finally(() => {
        if (mine === turn.current) setLoading(false);
      });
  }, []);

  useEffect(() => {
    reload();
    const off = onChange(reload);
    return () => {
      off();
      turn.current += 1;
    };
  }, [reload]);

  return { ...loaded, loading, reload };
}
