// Reads a new issue's step again shortly after it appears, until its dates are in (services/pathway/
// listRereads.ts says when). Used by the lists (useAllInitiatives) and by each card (IssueCard); what one
// has asked for, the other does not ask again. A vote's closing time is useCloseWatch's.
import { useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchInitiativeStage } from '../store/slices/communitiesSlice';
import { nextReread, noteReread, type ListedStep, type Tries } from '../services/pathway/listRereads';

// For the life of the page, shared by every list and card.
const tries: Tries = new Map();

/** `issues`: keep the array the same while nothing in it changed. */
export function useListRereads(issues: readonly ListedStep[]): void {
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);

  useEffect(() => {
    if (!serverUrl || !publicKey) return undefined;
    let timer: number | undefined;
    const look = () => {
      const now = Date.now();
      let soonest = Infinity;
      for (const issue of issues) {
        let next = nextReread(issue, tries, now);
        if (next !== null && next <= now) {
          noteReread(tries, issue.id, now);
          void dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: issue.id }));
          // The answer brings this effect again; this is for one that fails.
          next = nextReread(issue, tries, now);
        }
        if (next !== null) soonest = Math.min(soonest, next);
      }
      if (soonest !== Infinity) timer = window.setTimeout(look, Math.max(soonest - now, 0));
    };
    look();
    return () => window.clearTimeout(timer);
  }, [issues, serverUrl, publicKey, dispatch]);
}
