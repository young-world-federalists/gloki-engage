import { useEffect, useState } from 'react';

/** A longer wait than this overflows a browser's timer; the page is not left open for so long. */
const LONGEST = 2 ** 31 - 1;

/** Whether a moment (milliseconds) has come; the page shows again when it does. */
export function usePassed(at: number): boolean {
  const [now, setNow] = useState(() => Date.now());
  const passed = now >= at;
  useEffect(() => {
    if (passed || Number.isNaN(at)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(at - Date.now(), 0) + 50, LONGEST));
    return () => window.clearTimeout(timer);
  }, [at, passed]);
  return passed;
}
