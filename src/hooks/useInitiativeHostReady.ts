import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchCollaborations } from '../store/slices/communitiesSlice';
import { hostedContract } from '../services/contractHosts';
import { isDemoDataMode } from '../services/dataMode';

/**
 * For routes that reach an initiative without its host in the URL (e.g.
 * /mandate/:communityId/:mandateId): every call to an initiative must go to
 * its creator's node, which is learned from the community's initiative list.
 * Loads that list when the host isn't known yet; true once it is (or once the
 * load settles, so a missing initiative still renders its empty state).
 * `listError`: the list could not be read, so an initiative that is then not found may well exist.
 */
export function useInitiativeHostReady(communityId: string | undefined, initiativeId: string | undefined): { ready: boolean; listError: unknown } {
  const dispatch = useAppDispatch();
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const known = !initiativeId || isDemoDataMode() || !!hostedContract(initiativeId);
  const [settled, setSettled] = useState<{ listError?: unknown } | null>(null);

  useEffect(() => {
    if (known || !communityId || !serverUrl || !publicKey) return;
    let cancelled = false;
    dispatch(fetchCollaborations({ serverUrl, publicKey, contractId: communityId })).then((action) => {
      if (cancelled) return;
      if (!fetchCollaborations.rejected.match(action)) setSettled({});
      // The store carries an error as a plain object: an Error again, for errorKind.
      else setSettled({ listError: Object.assign(new Error(action.error.message), { code: action.error.code }) });
    });
    return () => {
      cancelled = true;
    };
  }, [known, communityId, serverUrl, publicKey, dispatch]);

  return { ready: known || !!settled, listError: known ? undefined : settled?.listError };
}
