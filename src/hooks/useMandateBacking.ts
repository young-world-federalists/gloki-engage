import { useCallback, useEffect, useRef, useState } from 'react';
import { backMandate, readBacking, stopBackingMandate, type Backing } from '../services/contracts/mandateReads';
import { readBackingNews } from '../services/contracts/mandateNews';
import { readOrder } from '../services/pathway/readOrder';
import { useContractSync } from '../components/collaboration/flows/shared/useContractSync';
import { isDemoDataMode } from '../services/dataMode';
import { useAppSelector } from '../store/hooks';
import { reportError } from '../services/errorText';

export interface UseMandateBackingResult {
  /** Who agrees with the result now; null until the first read lands. */
  backing: Backing | null;
  /** The first read failed and nothing was read. */
  failed: boolean;
  /** A write of the reader's is on its way. */
  busy: boolean;
  /** Agrees with the result (once per person). Throws when the write is refused. */
  back: () => Promise<void>;
  /** Takes the reader's agreement away. Throws when the write is refused. */
  stop: () => Promise<void>;
}

/**
 * Agreeing with a result, as a plain count of people (PLAN.md 5.2 W1-G), on both data layers. Read
 * again when a real issue tells it was written to (demo issues do not), and after the reader's own
 * write. Reading deploys and joins nothing; on the demo the first person to agree makes the part
 * that holds it (`backMandate`).
 */
export function useMandateBacking(issueId: string | null): UseMandateBackingResult {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const country = (publicKey && profiles[publicKey]?.country) || 'OTHER';

  const [read, setRead] = useState<{ id: string; value: Backing } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = useRef(issueId);
  useEffect(() => {
    current.current = issueId;
  }, [issueId]);

  const [order] = useState(readOrder);

  const readNow = useCallback(async (id: string, ask = readBacking) => {
    if (!serverUrl || !publicKey) return;
    const turn = order.start();
    try {
      const value = await ask(serverUrl, publicKey, id);
      if (current.current !== id || !order.lands(turn)) return;
      setRead({ id, value });
      setFailedFor(null);
    } catch (err) {
      reportError('useMandateBacking', err);
      if (current.current === id) setFailedFor(id);
    }
  }, [serverUrl, publicKey, order]);

  useEffect(() => {
    if (!issueId || !serverUrl || !publicKey) return;
    let cancelled = false;
    const turn = order.start();
    (async () => {
      try {
        const value = await readBacking(serverUrl, publicKey, issueId);
        if (cancelled || !order.lands(turn)) return;
        setRead({ id: issueId, value });
        setFailedFor(null);
      } catch (err) {
        reportError('useMandateBacking', err);
        if (!cancelled) setFailedFor(issueId);
      }
    })();
    return () => { cancelled = true; };
  }, [issueId, serverUrl, publicKey, order]);
  // Caught up after lost events too, and every minute for a reader whose node gets none: this count is no
  // ballot, and `readBackingNews` asks for it in the same words for every reader, never with the reader's id.
  useContractSync(isDemoDataMode() ? null : issueId, () => {
    if (issueId) void readNow(issueId, readBackingNews);
  }, { catchUp: true });

  const write = useCallback(async (act: 'back' | 'stop') => {
    if (!issueId || !serverUrl || !publicKey) return;
    setBusy(true);
    try {
      if (act === 'back') await backMandate(serverUrl, publicKey, issueId, country);
      else await stopBackingMandate(serverUrl, publicKey, issueId);
      // Read again before the button comes back, so it never shows the old state.
      await readNow(issueId);
    } finally {
      setBusy(false);
    }
  }, [issueId, serverUrl, publicKey, country, readNow]);

  const backing = read && read.id === issueId ? read.value : null;
  return {
    backing,
    failed: !backing && failedFor === issueId,
    busy,
    back: useCallback(() => write('back'), [write]),
    stop: useCallback(() => write('stop'), [write]),
  };
}
