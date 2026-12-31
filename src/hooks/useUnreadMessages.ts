import { useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { hasPeople } from '../features';
import { currentAgent } from '../services/ibc';
import { isDemoDataMode } from '../services/dataMode';

// The unread dot and the "For you" line: counts only, never a name or a text.
// One snapshot for the whole app, as useDoorKnocks keeps one. The first check of
// a session starts from home or an /identity page alone: reading a conversation
// another node holds calls that node, and a vote or round page must never do so.
// Later checks follow events, on the same pages only.

// Loaded only where messages are shown: their encryption is no part of what
// every page downloads.
const messageService = () => import('../services/messages');

interface Unread {
  messages: number;
  requests: number;
  total: number;
}

const NONE: Unread = { messages: 0, requests: 0, total: 0 };

let snapshot: { agent: string; counts: Unread } = { agent: '', counts: NONE };
let checkedFor = '';
let stale = false;
let reading: Promise<void> | null = null;
const listeners = new Set<() => void>();

async function count(): Promise<void> {
  const agent = currentAgent();
  if (!agent) return;
  const { listConversations, listRequests } = await messageService();
  const requests = (await listRequests()).length;
  const messages = (await listConversations()).reduce((sum, c) => sum + c.unread, 0);
  if (currentAgent() !== agent) return;
  snapshot = { agent, counts: { messages, requests, total: messages + requests } };
  listeners.forEach((l) => l());
}

function check(): void {
  stale = false;
  if (reading) {
    stale = true;
    return;
  }
  reading = count()
    // No text in the log: an error from here carries none, but the rule is simpler than the proof.
    .catch(() => console.info('[Messages] counts not read'))
    .finally(() => {
      reading = null;
      // Only where one may start (above): on another page it waits for the next home or /identity page.
      if (stale && shownOn > 0) check();
    });
}

// One listener for however many places show the counts. A change heard on
// another page waits for the next home or /identity page.
let shownOn = 0;
let watching = false;
function changed(): void {
  if (shownOn > 0) check();
  else stale = true;
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getSnapshot = () => snapshot;

const startsHere = (pathname: string): boolean => pathname === '/' || pathname.startsWith('/identity');

/** How many messages and requests wait. Zero where messages are not shown. */
export function useUnreadMessages(): Unread {
  const current = useSyncExternalStore(subscribe, getSnapshot);
  const { pathname } = useLocation();
  const on = hasPeople('messages') && !isDemoDataMode();
  const agent = on ? (currentAgent() ?? '') : '';

  useEffect(() => {
    if (!agent || !startsHere(pathname)) return;
    shownOn += 1;
    if (!watching) {
      watching = true;
      void messageService().then(({ onChange }) => onChange(changed));
    }
    if (checkedFor !== agent || stale) {
      checkedFor = agent;
      check();
    }
    return () => {
      shownOn -= 1;
    };
  }, [agent, pathname]);

  return agent && current.agent === agent ? current.counts : NONE;
}
