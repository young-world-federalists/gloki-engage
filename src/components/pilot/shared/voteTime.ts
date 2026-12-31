import { useCallback, useEffect, useState } from 'react';
import { onVoteClock, voteNow } from '../../../services/pathway/voteClock';

/**
 * The time a round's moments are judged by (services/pathway/voteClock.ts): the
 * device's clock, corrected by the address this site itself is served from. It
 * asks nobody. The value stands still until `look` is called, or until the
 * clock is put right: what a page decided before then is decided again.
 */
export function useVoteTime(): [now: number, look: () => void] {
  const [now, setNow] = useState(voteNow);
  const look = useCallback(() => setNow(voteNow()), []);
  useEffect(() => onVoteClock(look), [look]);
  return [now, look];
}
