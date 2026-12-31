import { useCallback, useEffect, useRef, useState } from 'react';
import {
  askAgain,
  listConversations,
  listRequests,
  listSent,
  onChange,
  peekConversations,
  status as readStatus,
  type ConversationSummary,
  type MessageRequest,
  type MessagesStatus,
  type SentRequest,
} from '../services/messages';
import { PEEK_AFTER_MS } from './useConversation';

interface Loaded {
  status: MessagesStatus;
  requests: MessageRequest[];
  conversations: ConversationSummary[];
  /** First messages of the reader's own that nobody answered yet. */
  sent: SentRequest[];
  failed: boolean;
}

const START: Loaded = { status: 'loading', requests: [], conversations: [], sent: [], failed: false };

/** The Messages page: whether messages are on, the requests and the conversations. */
export function useMessages(): Loaded & { loading: boolean; reload: () => void; tryAgain: () => void } {
  const [loaded, setLoaded] = useState<Loaded>(START);
  const [loading, setLoading] = useState(true);
  // Only the newest read is shown: an older one may answer later.
  const turn = useRef(0);

  const reload = useCallback(() => {
    const mine = ++turn.current;
    const read = async (): Promise<Loaded> => {
      const status = await readStatus();
      if (status !== 'on') return { ...START, status, failed: status === 'unreachable' };
      const early = setTimeout(() => void peek().catch(() => undefined), PEEK_AFTER_MS);
      try {
        const requests = await listRequests();
        const conversations = await listConversations();
        return { status, requests, conversations, sent: await listSent(), failed: false };
      } finally {
        clearTimeout(early);
      }
    };
    // A server is slow: what this browser knows is listed meanwhile, never over a list already there.
    const peek = async () => {
      const [conversations, sent] = [await peekConversations(), await listSent()];
      if (mine === turn.current) setLoaded((before) => (before.status === 'loading' ? { ...START, status: 'on', conversations, sent } : before));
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

  const tryAgain = useCallback(() => {
    askAgain();
    reload();
  }, [reload]);

  useEffect(() => {
    reload();
    const off = onChange(reload);
    return () => {
      off();
      turn.current += 1;
    };
  }, [reload]);

  return { ...loaded, loading, reload, tryAgain };
}
