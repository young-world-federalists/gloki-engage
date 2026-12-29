import { useEffect, useState } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchCollaborations } from '../store/slices/communitiesSlice';
import { hostFromCommunity, isHostedFrom, releaseInitiativeHost } from '../services/contracts/glokiEngageInitiative';
import { isDemoDataMode } from '../services/dataMode';

/**
 * For routes that reach an initiative without its host in the URL (e.g.
 * /mandate/:communityId/:mandateId): every call to an initiative must go to
 * its creator's node, which is learned from the community's initiative list.
 * Another community may list the same issue at another node: only this page's community says where.
 * Loads that list when it hasn't said yet; true once it is (or once the
 * load settles, so a missing initiative still renders its empty state).
 * `listError`: the list could not be read, so an initiative that is then not found may well exist.
 */
export function useInitiativeHostReady(communityId: string | undefined, initiativeId: string | undefined): { ready: boolean; listError: unknown } {
  const dispatch = useAppDispatch();
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const known = !initiativeId || !communityId || isDemoDataMode() || isHostedFrom(communityId, initiativeId);
  const page = `${communityId} ${initiativeId}`;
  const [answer, setAnswer] = useState<{ page: string; listError?: unknown } | null>(null);
  const settled = answer?.page === page ? answer : null;

  useEffect(() => {
    if (known || !communityId || !initiativeId || !serverUrl || !publicKey) return;
    let cancelled = false;
    dispatch(fetchCollaborations({ serverUrl, publicKey, contractId: communityId })).then((action) => {
      if (cancelled) return;
      if (hostFromCommunity(communityId, initiativeId) || !fetchCollaborations.rejected.match(action)) setAnswer({ page });
      // The store carries an error as a plain object: an Error again, for errorKind.
      else setAnswer({ page, listError: Object.assign(new Error(action.error.message), { code: action.error.code }) });
    });
    return () => {
      cancelled = true;
    };
  }, [known, communityId, initiativeId, page, serverUrl, publicKey, dispatch]);

  // While the page is open no other community's list moves the issue; afterwards the lists go by the first listing.
  useEffect(() => {
    if (!communityId || !initiativeId || isDemoDataMode()) return undefined;
    hostFromCommunity(communityId, initiativeId);
    return () => releaseInitiativeHost(initiativeId, communityId);
  }, [communityId, initiativeId]);

  return { ready: known || !!settled, listError: known ? undefined : settled?.listError };
}
