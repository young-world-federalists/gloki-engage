// The time a vote's close is judged by. A phone's own clock can be wrong by a day, and it alone used
// to decide whether a vote was over: a phone running ahead showed the count so far as the result, one
// running behind still offered the ballot after the close.
//
// The device's clock is corrected by the `Date` header of the site the app itself was loaded from, asked
// when the app opens, when its tab comes back and when its connection does (main.tsx). Every reader asks the same, whatever they
// did in a vote, and no node and no ballot box is asked. Times on the ledger would not do: they say only
// "not earlier than", so they never show that a phone runs ahead.
//
// Without an answer (offline, a site that sends no date) the device's own clock stands, as before.
// Pure apart from `keepVoteClock` (npm run test:pathway).

/** A clock this close is right: the header counts whole seconds, and a kept answer can be minutes old. */
export const CLOCK_SLACK_MS = 2 * 60_000;
/** The longest anything waits for the first answer. */
const READY_MS = 3000;
/** Asked again at most this often. */
const AGAIN_MS = 60_000;

let offset = 0;
/**
 * The site's own time as last heard, and the page's running time then (which nobody can set). It is never
 * earlier than this plus what has run since: so a device clock put right (set back) while a correction for
 * it is in force does not take the correction twice.
 */
let heard: { at: number; ran: number } | null = null;
const listeners = new Set<() => void>();

/** Now, in ms, by the corrected clock. Use it wherever the app asks whether a vote is over. */
export const voteNow = (): number => {
  const now = Date.now() + offset;
  return heard ? Math.max(now, heard.at + performance.now() - heard.ran) : now;
};

/** Sets the correction (`null`: not known, the last one stands). */
export function setClockOffset(ms: number | null): void {
  if (ms === null || !Number.isFinite(ms)) return;
  const moved = Math.abs(ms - offset) > CLOCK_SLACK_MS;
  offset = ms;
  if (moved) for (const listener of [...listeners]) listener();
}

/**
 * Calls `listener` when the clock was put right by more than a little: the first answer can come after
 * `voteClockReady` gave up on it, and what a page decided before then has to be decided again. Never
 * called on a device whose clock is right. Returns a function that stops it.
 */
export function onVoteClock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * What to add to the device's clock, from one answer of the site: 0 when the clock is within
 * CLOCK_SLACK_MS of it, null when the answer does not say. `sentAt` and `gotAt` are the device's
 * times around the request. `age` is how long a cache on the way had kept the answer, in seconds: some
 * caches date it anew and some do not, so any clock between the two readings counts as right, and one
 * outside them is moved to the nearer one: that never makes a clock worse than it was.
 */
export function clockOffset(date: string | null, age: string | null, sentAt: number, gotAt: number): number | null {
  const at = date ? Date.parse(date) : Number.NaN;
  // A device whose clock was set during the request says nothing either.
  if (!Number.isFinite(at) || gotAt < sentAt || gotAt - sentAt > 60_000) return null;
  const kept = Math.max(0, Number(age) || 0) * 1000;
  const middle = (sentAt + gotAt) / 2;
  if (gotAt < at - CLOCK_SLACK_MS) return Math.round(at - middle);
  if (sentAt > at + kept + CLOCK_SLACK_MS) return Math.round(at + kept - middle);
  return 0;
}

let ready: Promise<void> = Promise.resolve();
/** Ends once the first answer is in, or after 3 s: await it before deciding that a vote is over, or not yet. */
export const voteClockReady = (): Promise<void> => ready;

/** Keeps the correction, from `site` (the app's own address). Called once, before the app is drawn. */
export function keepVoteClock(site: string): void {
  let asked = { ran: Number.NEGATIVE_INFINITY, at: 0 };
  const ask = async (): Promise<void> => {
    const sentAt = Date.now();
    asked = { ran: performance.now(), at: sentAt };
    try {
      const answer = await fetch(site, { method: 'HEAD', cache: 'no-store', credentials: 'omit' });
      if (!answer.ok) return;
      const date = answer.headers.get('date');
      const ms = clockOffset(date, answer.headers.get('age'), sentAt, Date.now());
      if (ms === null) return;
      heard = { at: Date.parse(date ?? ''), ran: performance.now() };
      setClockOffset(ms);
    } catch {
      // Offline: the last correction stands.
    }
  };
  ready = Promise.race([ask(), new Promise<void>((done) => { setTimeout(done, READY_MS); })]);
  // Someone may have put their clock right meanwhile. The page's running time stops while a phone sleeps,
  // so a device clock that went another way than it (a sleep, or a clock that was set) asks too.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') return;
    const ran = performance.now() - asked.ran;
    if (ran > AGAIN_MS || Math.abs(Date.now() - asked.at - ran) > CLOCK_SLACK_MS) void ask();
  });
  // Opened with no connection: the first answer comes with it.
  window.addEventListener('online', () => void ask());
}
