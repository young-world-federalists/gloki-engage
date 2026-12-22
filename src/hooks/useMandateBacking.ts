import { useCallback, useEffect, useRef, useState } from 'react';
import { backMandate, readBacking, stopBackingMandate, type Backing } from '../services/contracts/mandateReads';
import { useContractSync } from '../components/collaboration/flows/shared/useContractSync';
import { useAppSelector } from '../store/hooks';
import { reportError } from '../services/errorText';

export interface UseMandateBackingResult {
  /** Who backs the mandate now; null until the first read lands. */
  backing: Backing | null;
  /** The first read failed and nothing was read. */
  failed: boolean;
  /** A write of the reader's is on its way. */
  busy: boolean;
  /** Backs the mandate (one backing per person). Throws when the write is refused. */
  back: () => Promise<void>;
  /** Takes the reader's backing away. Throws when the write is refused. */
  stop: () => Promise<void>;
}

/**
 * Backing a mandate, as a plain count of people (PLAN.md 5.2 W1-G): read from the real issue
 * itself, which holds its backing. Re-read when the issue tells it was written to, and after the
 * reader's own write. Nothing here deploys or joins: on a demo page the conviction control stays
 * (ConvictionStaking), so this hook is for real pages only.
 */
export function useMandateBacking(contractId: string | null): UseMandateBackingResult {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const country = (publicKey && profiles[publicKey]?.country) || 'OTHER';

  const [read, setRead] = useState<{ id: string; value: Backing } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = useRef(contractId);
  useEffect(() => {
    current.current = contractId;
  }, [contractId]);

  const [reads, setReads] = useState(0);
  const bump = useCallback(() => setReads((n) => n + 1), []);

  const readNow = useCallback(async (id: string) => {
    if (!serverUrl || !publicKey) return;
    try {
      const value = await readBacking(serverUrl, publicKey, id);
      if (current.current !== id) return;
      setRead({ id, value });
      setFailedFor(null);
    } catch (err) {
      reportError('useMandateBacking', err);
      if (current.current === id) setFailedFor(id);
    }
  }, [serverUrl, publicKey]);

  useEffect(() => {
    if (!contractId || !serverUrl || !publicKey) return;
    let cancelled = false;
    (async () => {
      try {
        const value = await readBacking(serverUrl, publicKey, contractId);
        if (cancelled) return;
        setRead({ id: contractId, value });
        setFailedFor(null);
      } catch (err) {
        reportError('useMandateBacking', err);
        if (!cancelled) setFailedFor(contractId);
      }
    })();
    return () => { cancelled = true; };
  }, [contractId, serverUrl, publicKey, reads]);
  useContractSync(contractId, bump);

  const write = useCallback(async (act: 'back' | 'stop') => {
    if (!contractId || !serverUrl || !publicKey) return;
    setBusy(true);
    try {
      if (act === 'back') await backMandate(serverUrl, publicKey, contractId, country);
      else await stopBackingMandate(serverUrl, publicKey, contractId);
      // Read again before the button comes back, so it never shows the old state.
      await readNow(contractId);
    } finally {
      setBusy(false);
    }
  }, [contractId, serverUrl, publicKey, country, readNow]);

  const backing = read && read.id === contractId ? read.value : null;
  return {
    backing,
    failed: !backing && failedFor === contractId,
    busy,
    back: useCallback(() => write('back'), [write]),
    stop: useCallback(() => write('stop'), [write]),
  };
}
