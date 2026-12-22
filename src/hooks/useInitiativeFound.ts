import { useEffect, useState } from 'react';
import { useAppSelector } from '../store/hooks';
import { contractRead } from '../services/api';
import type { IMethod } from '../services/interfaces';
import { errorKind } from '../services/errorText';

/**
 * 'missing': the layer answered and has no such issue. 'error': the layer could
 * not be reached, so nobody knows; the page says so and offers to try again
 * (never "Page not found, the link may be wrong" for a lost connection).
 */
export type FoundState = 'loading' | 'found' | 'missing' | 'error';

/**
 * Whether an initiative exists in the page's data layer (docs/DEMO_MODE.md):
 * the flag decides the layer, so an id from the other one — a demo id on a
 * real page, a real id on a demo page — comes back 'missing'. Call it inside
 * the page wrapper, so the read goes to the right layer.
 */
export function useInitiativeFound(initiativeId: string | undefined): { found: FoundState; error: unknown } {
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const [state, setState] = useState<{ id: string | undefined; found: FoundState; error?: unknown }>({ id: undefined, found: 'loading' });

  useEffect(() => {
    if (!serverUrl || !publicKey || !initiativeId) return;
    let cancelled = false;
    contractRead({
      serverUrl,
      publicKey,
      contractId: initiativeId,
      method: { name: 'get_details', values: {} } as IMethod,
    })
      .then((details: unknown) => {
        // The real node answers an unknown contract with {"message": "no such
        // contract"}; the demo layer answers null. Either way: not here.
        const ok = !!details && typeof details === 'object' && !('message' in details) && Object.keys(details).length > 0;
        if (!cancelled) setState({ id: initiativeId, found: ok ? 'found' : 'missing' });
      })
      .catch((err: unknown) => {
        // The layer said "no such contract" (or refused the read: not an issue): not here.
        // Anything else (no answer, signed out, a closed window) is not an answer.
        const kind = errorKind(err);
        const found: FoundState = kind === 'notFound' || kind === 'refused' ? 'missing' : 'error';
        if (!cancelled) setState({ id: initiativeId, found, error: err });
      });
    return () => {
      cancelled = true;
    };
  }, [serverUrl, publicKey, initiativeId]);

  return state.id === initiativeId ? { found: state.found, error: state.error } : { found: 'loading', error: undefined };
}
