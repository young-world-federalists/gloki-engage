import { useEffect, useState } from 'react';

const MINUTE = 60_000;
/** When the person is told that time runs out. */
const SOON_MS = 15 * MINUTE;
/**
 * From here on a ballot goes on the ledger at once and by itself: the boxes'
 * last collection (`margin` of HANDIN_RULES, services/ballot/handin.ts) is over.
 */
const ALONE_MS = 10 * MINUTE;

export type Closing = 'far' | 'soon' | 'alone';

const closingAt = (closesAt: number, now: number): Closing =>
  closesAt - now <= ALONE_MS ? 'alone' : closesAt - now <= SOON_MS ? 'soon' : 'far';

/** How near the close is, by this device's clock. Changes by itself as time passes. */
export function useClosing(closesAt: number): Closing {
  const [closing, setClosing] = useState<Closing>(() => closingAt(closesAt, Date.now()));
  useEffect(() => {
    let timer: number;
    const look = () => {
      const now = Date.now();
      const at = closingAt(closesAt, now);
      setClosing(at);
      if (at === 'alone') return;
      const wait = closesAt - now - (at === 'far' ? SOON_MS : ALONE_MS);
      // Longer waits than a timer can hold are taken in parts.
      timer = window.setTimeout(look, Math.min(wait + 50, 2 ** 31 - 1));
    };
    look();
    return () => window.clearTimeout(timer);
  }, [closesAt]);
  return closing;
}
