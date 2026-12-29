import { useEffect } from 'react';
import { voteNow } from '../../../services/pathway/voteClock';
import { useVoteTime } from '../shared/voteTime';

/** A longer wait than this overflows a browser's timer; the page is not left open for so long. */
const LONGEST = 2 ** 31 - 1;

/** Whether a moment (milliseconds) has come, by the vote's clock; the page shows again when it does. */
export function usePassed(at: number): boolean {
  const [now, look] = useVoteTime();
  const passed = now >= at;
  useEffect(() => {
    if (passed || Number.isNaN(at)) return;
    const timer = window.setTimeout(look, Math.min(Math.max(at - voteNow(), 0) + 50, LONGEST));
    return () => window.clearTimeout(timer);
  }, [at, passed, now, look]);
  return passed;
}
