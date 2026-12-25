import { useEffect, useSyncExternalStore } from 'react';
import { myContracts, read, currentAgent } from '../services/ibc';
import { knocksAtMyDoor, onKnock } from '../services/contracts/communityDoor';
import { getCommunityDetails } from '../services/contracts/glokiEngageCommunity';
import { cleanName } from '../utils/joinRequest';

// The people waiting at this person's door (services/contracts/communityDoor.ts):
// knocks for a community they belong to, from someone no member has let in yet.
// One snapshot for the whole app (the header's dot, the menu's rows), read again
// on a page change at most every half minute, and at once when someone knocks.

export interface WaitingKnock {
  agent: string;
  community: string;
  communityName: string;
  name: string;
}

const FRESH_MS = 30_000;

let snapshot: { agent: string; list: WaitingKnock[] } = { agent: '', list: [] };
let readAt = 0;
let reading: Promise<void> | null = null;
// Someone knocked, or was let in, while the door was being read: that read may have missed it.
let readAgain = false;
// People a member has let in, by community. The app never takes that back, so they are not asked about twice.
const inAlready = new Set<string>();
const listeners = new Set<() => void>();
const names = new Map<string, string>();

function publish(next: typeof snapshot) {
  snapshot = next;
  listeners.forEach((l) => l());
}

async function readKnocks(): Promise<void> {
  const agent = currentAgent();
  if (!agent) return;
  const knocks = await knocksAtMyDoor();
  if (knocks.length === 0) {
    publish({ agent, list: [] });
    return;
  }
  const held = new Set((await myContracts(true)).map((c) => c.id.toLowerCase()));
  const waiting: WaitingKnock[] = [];
  for (const k of knocks) {
    if (!held.has(k.community.toLowerCase())) continue;
    const key = `${k.community} ${k.agent}`.toLowerCase();
    if (inAlready.has(key)) continue;
    const letIn = await read(k.community, 'is_let_in', { who: k.agent }).catch(() => null);
    if (letIn === true) inAlready.add(key);
    if (letIn !== false) continue;
    if (!names.has(k.community)) {
      const details = await getCommunityDetails({ contractId: k.community }).catch(() => null);
      names.set(k.community, details?.name ?? '');
    }
    waiting.push({ agent: k.agent, community: k.community, communityName: names.get(k.community) ?? '', name: cleanName(k.name) });
  }
  if (currentAgent() === agent) publish({ agent, list: waiting });
}

/** Reads the door again: now, or only if the last read is old. Never throws. */
export function refreshKnocks(force = true): Promise<void> {
  if (!force && Date.now() - readAt < FRESH_MS) return reading ?? Promise.resolve();
  if (reading) {
    readAgain ||= force;
    return reading;
  }
  readAt = Date.now();
  const untilCurrent = async (): Promise<void> => {
    do {
      readAgain = false;
      await readKnocks();
    } while (readAgain);
  };
  reading = untilCurrent()
    .catch((err) => console.info('[Door] knocks not read:', err instanceof Error ? err.message : err))
    .finally(() => {
      reading = null;
    });
  return reading;
}

let offKnock: (() => void) | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  offKnock ??= onKnock(() => void refreshKnocks());
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => snapshot;

/** Who is waiting at the signed-in person's door. Reads it when stale; `pathname` re-checks on a page change. */
export function useDoorKnocks(me: string, pathname = ''): WaitingKnock[] {
  const current = useSyncExternalStore(subscribe, getSnapshot);
  useEffect(() => {
    if (me) void refreshKnocks(false);
  }, [me, pathname]);
  return me && current.agent.toLowerCase() === me.toLowerCase() ? current.list : [];
}
