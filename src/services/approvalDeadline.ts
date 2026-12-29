// The node's approval page with a time limit. The page signs a call and sends it in one step, so once
// it is open the app cannot stop what the person approves there: a vote approved after its close would
// go in, and nobody can tell it from the others afterwards (a ballot carries no time). So a call with a
// limit never opens the page once the time is up, and closes the page when the time runs out.
import { coded } from './errorText.ts';

const MAX_DELAY_MS = 2 ** 31 - 1;
/** How long a page told to close has to do it (the client looks every half second). */
const CLOSING_MS = 1500;

/** Throws `too-late` when no time is left: nothing was sent. */
export function checkTimeLeft(timeLeft?: () => number): void {
  if (timeLeft && timeLeft() <= 0) throw coded('Too late: nothing was sent', 'too-late');
}

/**
 * Runs `open`, which opens the node's page and resolves with its answer. `timeLeft` (ms) is asked
 * just before. When it runs out while the page is open, the page is closed and the call fails with
 * `time-ran-out`: the approval may have been given a moment before, so nobody knows whether it was sent.
 * `page`: the page, when it is open already; else it is the window `open` opens (the client opens it
 * at once and keeps it to itself).
 */
export function approveInTime<T>(open: () => Promise<T>, timeLeft?: () => number, page: Window | null = null): Promise<T> {
  if (!timeLeft) return open();
  try {
    checkTimeLeft(timeLeft);
  } catch (err) {
    page?.close();
    return Promise.reject(err as Error);
  }
  let shown = page;
  const openWindow = window.open;
  window.open = (...args: Parameters<typeof window.open>) => (shown = openWindow.apply(window, args));
  let answer: Promise<T>;
  try {
    answer = open();
  } finally {
    window.open = openWindow;
  }
  let ranOut = false;
  let timer: ReturnType<typeof setTimeout>;
  // A page that will not close (an installed app on a phone can open it in a browser of its own) never
  // answers either: the person is not kept waiting for it.
  const givenUp = new Promise<never>((_, reject) => {
    const wait = () => {
      timer = setTimeout(() => {
        if (timeLeft() > 0) {
          wait();
          return;
        }
        ranOut = true;
        shown?.close();
        timer = setTimeout(() => reject(new Error('the approval window did not close')), CLOSING_MS);
      }, Math.min(Math.max(timeLeft(), 0), MAX_DELAY_MS));
    };
    wait();
  });
  return Promise.race([answer, givenUp])
    .catch((err: unknown) => {
      throw ranOut ? coded('The time ran out while the approval page was open', 'time-ran-out', err) : err;
    })
    .finally(() => clearTimeout(timer));
}
