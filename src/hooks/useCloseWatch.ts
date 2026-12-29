import { useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { fetchInitiativeStage } from '../store/slices/communitiesSlice';
import { closeIsDue, closeWait } from '../services/pathway/closeWatch';
import { onVoteClock, voteNow } from '../services/pathway/voteClock';

/**
 * For a list of issues: reads a vote's issue again just after its kept closing time, so its card goes
 * from the Vote to the Result with no reload. Tried again each minute while the read fails, and when
 * the tab is looked at again (a phone stops timers meanwhile). The same reads for every reader.
 */
export function useCloseWatch(issueIds: readonly string[]): void {
  const dispatch = useAppDispatch();
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const closes = useAppSelector((s) => s.communities.initiativeCloses);
  // By value: the effect runs again only when a vote or its closing time changes.
  const watched = JSON.stringify(issueIds.filter((id) => closes[id]).map((id) => [id, closes[id]]));

  // The clock was put right after the first reads: what they took for closed or open is read again.
  const all = JSON.stringify(issueIds);
  useEffect(() => {
    if (!serverUrl || !publicKey) return undefined;
    return onVoteClock(() => {
      (JSON.parse(all) as string[]).forEach((initiativeId) => void dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId })));
    });
  }, [all, serverUrl, publicKey, dispatch]);

  useEffect(() => {
    const votes = JSON.parse(watched) as [string, string][];
    if (!serverUrl || !publicKey || votes.length === 0) return undefined;
    let timer: number | undefined;
    const wait = (tried: boolean) => {
      window.clearTimeout(timer);
      const ms = closeWait(votes.map(([, at]) => at), voteNow(), tried);
      if (ms !== null) timer = window.setTimeout(look, ms);
    };
    const look = () => {
      const due = votes.filter(([, at]) => closeIsDue(at, voteNow()));
      due.forEach(([initiativeId]) => void dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId })));
      wait(due.length > 0);
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') look();
    };
    wait(false);
    document.addEventListener('visibilitychange', onVisible);
    const stopClock = onVoteClock(() => wait(false));
    return () => {
      stopClock();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [watched, serverUrl, publicKey, dispatch]);
}
