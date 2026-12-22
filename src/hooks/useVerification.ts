import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAppSelector } from '../store/hooks';
import { type TrustState } from '../services/trustModel';
import { useVerificationRegistry } from './useVerificationRegistry';
import { reportError } from '../services/errorText';
import {
  getVerificationState,
  listVerifiedMembers,
  type MemberSummary,
  type VerificationCtx,
  type VerificationState,
} from '../services/verification';

export interface UseVerification {
  ctx: VerificationCtx | null;
  state: VerificationState | null;
  refetch: () => Promise<void>;
  /** True when the last read of the request lists failed. A page shows a retry, never an endless "Loading". */
  error: boolean;
  /** Vouches from verified people the user holds, per the verification contract. */
  vouchCount: number;
  trust: TrustState;
}

/**
 * The user's app-wide verification state through the seam. Verified means
 * "on the verification contract's list" (useVerificationRegistry), the single
 * source of truth; the request lists arrive from the seam. `refetch` refreshes
 * both, so every writer stays in step with the contract.
 */
export function useVerification(): UseVerification {
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const registry = useVerificationRegistry();
  const [state, setState] = useState<VerificationState | null>(null);
  const [error, setError] = useState(false);

  const ctx = useMemo<VerificationCtx | null>(
    () => (serverUrl && publicKey ? { serverUrl, publicKey } : null),
    [serverUrl, publicKey],
  );

  const { refresh: refreshRegistry, status: registryStatus } = registry;
  const refetch = useCallback(async () => {
    if (!ctx) return;
    await refreshRegistry();
    try {
      setState(await getVerificationState(ctx));
      setError(false);
    } catch (err) {
      setError(true);
      throw err;
    }
  }, [ctx, refreshRegistry]);

  const vouchCount = publicKey ? registry.vouchCountOf(publicKey) : 0;
  const verified = !!publicKey && registry.isVerified(publicKey);
  const trust: TrustState = verified ? 'verified' : vouchCount > 0 ? 'vouched' : 'unverified';

  useEffect(() => {
    if (!ctx) return;
    let cancelled = false;
    getVerificationState(ctx)
      .then((next) => {
        if (cancelled) return;
        setState(next);
        setError(false);
      })
      .catch((err) => {
        reportError('useVerification', err);
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ctx, registryStatus]);

  return { ctx, state, refetch, error, vouchCount, trust };
}

export interface UseVerifiedMembers {
  members: MemberSummary[];
  byKey: Map<string, MemberSummary>;
  loading: boolean;
}

/** The verified people this reader may see (except the user), as a list and by key. */
export function useVerifiedMembers(): UseVerifiedMembers {
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const [members, setMembers] = useState<MemberSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const { status } = useVerificationRegistry();

  useEffect(() => {
    if (!serverUrl || !publicKey) return;
    let cancelled = false;
    listVerifiedMembers({ serverUrl, publicKey })
      .then((list) => {
        if (!cancelled) setMembers(list);
      })
      .catch(() => {
        if (!cancelled) setMembers([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [serverUrl, publicKey, status]);

  const byKey = useMemo(() => new Map(members.map((m) => [m.publicKey, m])), [members]);

  return { members, byKey, loading };
}
