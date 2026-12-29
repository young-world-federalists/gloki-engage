// Reads a listed issue's step again when it changes without an event: at a vote's kept closing time,
// and shortly after a new issue appears (services/pathway/listRereads.ts says when). Used by the lists
// (useAllInitiatives) and by each card (IssueCard); what one has asked for, the other does not ask again.
import { useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchInitiativeStage } from '../store/slices/communitiesSlice';
import { nextReread, noteReread, type ListedStep, type Tries } from '../services/pathway/listRereads';

// For the life of the page, shared by every list and card.
const tries: Tries = new Map();
/** The longest wait one browser timer takes; a later time is looked at again then. */
const LONGEST_MS = 2 ** 31 - 1;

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
        if (next && next.at <= now) {
          noteReread(tries, next.key, now);
          void dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: issue.id }));
          // The answer brings this effect again; this is for one that fails.
          next = nextReread(issue, tries, now);
        }
        if (next) soonest = Math.min(soonest, next.at);
      }
      if (soonest !== Infinity) timer = window.setTimeout(look, Math.min(Math.max(soonest - now, 0), LONGEST_MS));
    };
    look();
    return () => window.clearTimeout(timer);
  }, [issues, serverUrl, publicKey, dispatch]);
}
