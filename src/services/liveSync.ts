// When a page reads again what it shows (PLAN.md 5.1, W0-4): the timing rules
// behind useContractSync and useIssueSnapshot, with no React, no browser and no
// node, so Node's test runner can check them (liveSync.test.ts).
//
// - A subscriber is called once for a burst of writes: 300 ms after the last,
//   and never twice within a second (READ_GAP_MS): a page reads each part at
//   most once a second, however the writes come (a vote's plan, then its move
//   a moment later).
// - Events sent while the stream was not open are lost, so a page catches up
//   when the stream is open again after `reconnecting` (or after `closed`,
//   once it had been open), when a tab comes back after 30 s or more hidden,
//   and when the browser is `online` again. While it is down the stream is
//   tried again at least every 3 s (reconnectPacer).
// - An issue page reads once when it opens, whatever copy a list handed it
//   (openingReadIn).
// - A reader whose node holds nothing gets no events: the issue page on
//   screen reads again every 60 s while it is visible.
// - A page's own action of several writes (an author's move) holds the
//   contract's debounced subscribers on that page until it is done: they read
//   once (contractHolds).

/** How long a subscriber waits after the last event of a burst. */
export const DEBOUNCE_MS = 300;
/** The least time between two calls of one subscriber. */
export const READ_GAP_MS = 1000;
/** A tab hidden at least this long reads again when it comes back. */
export const HIDDEN_CATCH_UP_MS = 30_000;
/** The issue page's re-read for a reader whose node holds nothing. */
export const POLL_MS = 60_000;

/**
 * How long one answer serves every reader of the same public copy (services/ibc.ts,
 * PUBLIC_READ_SHARE_MS): a read made sooner is given that answer again.
 */
export const ANSWER_SHARED_MS = 2000;
/** A read started this short a time ago is the opening page's own first read, not a list's. */
export const OPENING_OWN_MS = 200;

/**
 * An issue page opens on a copy of the issue that a list may have read long
 * ago, or a moment ago while the issue was still being written: it always
 * reads again. Says how long to wait first, so that the read is not answered
 * from the list's own (0: at once), or null when the last read, started at
 * `lastReadAt`, is the page's own. The same for every reader.
 */
export function openingReadIn(lastReadAt: number, now: number): number | null {
  const age = now - lastReadAt;
  if (age < OPENING_OWN_MS) return null;
  return Math.max(0, ANSWER_SHARED_MS + 100 - age);
}

/** The event stream's states, as `@ouripoupko/ibc` names them. */
export type StreamState = 'connecting' | 'open' | 'reconnecting' | 'closed';

/** Time, for the rules here: the browser's in the app, a hand-moved one in tests. */
export interface Clock {
  now(): number;
  later(run: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
}

const realClock: Clock = {
  now: () => Date.now(),
  later: (run, ms) => setTimeout(run, ms),
  cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface Debounced {
  /** Something changed: call `run` once the burst is over (`ms` 0: at once). */
  poke(): void;
  /** Forget a call still waiting (the page went away). */
  cancel(): void;
  /** A call is waiting. */
  pending(): boolean;
}

/**
 * Calls `run` once, `ms` after the last of a burst of pokes, and at least
 * `gapMs` after its previous call (a burst that comes sooner waits for it).
 * With `ms` 0 or less every poke calls `run` at once, as pages did before.
 */
export function debounce(run: () => void, ms: number, clock: Clock = realClock, gapMs = 0): Debounced {
  let waiting: unknown = null;
  let lastRun = Number.NEGATIVE_INFINITY;
  const fire = () => {
    const wait = lastRun + gapMs - clock.now();
    if (wait > 0) {
      waiting = clock.later(fire, wait);
      return;
    }
    waiting = null;
    lastRun = clock.now();
    run();
  };
  return {
    poke() {
      if (ms <= 0) {
        run();
        return;
      }
      if (waiting !== null) clock.cancel(waiting);
      waiting = clock.later(fire, ms);
    },
    cancel() {
      if (waiting !== null) clock.cancel(waiting);
      waiting = null;
    },
    pending: () => waiting !== null,
  };
}

/**
 * Follows the stream's states and says when one calls for a catch-up: `open`
 * after `reconnecting`, or after `closed` once it had been open (a stream
 * turned back on). Not the first `open`: the page has just read everything.
 */
export function streamCatchUp(): (state: StreamState) => boolean {
  let wasOpen = false;
  let lost = false;
  return (state) => {
    if (state === 'open') {
      const catchUp = wasOpen && lost;
      wasOpen = true;
      lost = false;
      return catchUp;
    }
    if (state === 'reconnecting' || (state === 'closed' && wasOpen)) lost = true;
    return false;
  };
}

// ─── Holding a contract's reads during a page's own action ──────────────────
//
// An author's move is several writes in a row (the move, then its record and
// its planned date), each told by its own event. The page that makes them
// holds the contract's debounced subscribers until the last one is written,
// then each reads once: one read per move, from the move's own events. Other
// pages read as they always do. A subscriber called at once on every write
// (`debounceMs` 0: a secret ballot's read) is never held. A hold ends by
// itself after `HOLD_MAX_MS`, so a page never stops following a contract.

/** The longest a page holds a contract's reads. */
export const HOLD_MAX_MS = 30_000;

export interface ContractHolds {
  /** Holds `contractId`'s debounced calls on this page; call the result to let them go (once is enough). */
  hold(contractId: string, maxMs?: number): () => void;
  held(contractId: string): boolean;
  /** Told when a contract starts being held, and when the last hold on it ends. Returns a function that stops it. */
  watch(onHold: (contractId: string) => void, onRelease: (contractId: string) => void): () => void;
}

export function contractHolds(clock: Clock = realClock): ContractHolds {
  const counts = new Map<string, number>();
  const watchers = new Set<{ onHold: (id: string) => void; onRelease: (id: string) => void }>();
  return {
    hold(contractId, maxMs = HOLD_MAX_MS) {
      const first = !counts.has(contractId);
      counts.set(contractId, (counts.get(contractId) ?? 0) + 1);
      if (first) for (const w of [...watchers]) w.onHold(contractId);
      let done = false;
      const release = () => {
        if (done) return;
        done = true;
        clock.cancel(timer);
        const left = (counts.get(contractId) ?? 1) - 1;
        if (left > 0) {
          counts.set(contractId, left);
          return;
        }
        counts.delete(contractId);
        for (const w of [...watchers]) w.onRelease(contractId);
      };
      const timer = clock.later(release, maxMs);
      return release;
    },
    held: (contractId) => counts.has(contractId),
    watch(onHold, onRelease) {
      const w = { onHold, onRelease };
      watchers.add(w);
      return () => {
        watchers.delete(w);
      };
    },
  };
}

/** This page's holds (useContractSync follows them). */
export const pageHolds: ContractHolds = contractHolds();

// ─── Reconnecting the stream ────────────────────────────────────────────────
//
// The `@ouripoupko/ibc` client (0.2.0) waits before each new try at a broken
// stream: `reconnectDelayMs` doubled per failed try, at most 30 s. A node that
// restarts in 20 s would then be found up to 15 s after it is back. The app
// keeps each wait short instead, so a page catches up within 5 s of its node
// coming back: 1 s, 2 s, then every 3 s. Every page of every member waits the
// same, whatever they did. A stream down for 10 minutes or more goes back to
// the client's own back-off. Waiting less never asks the node for anything
// but the stream itself.

/** The longest wait between two tries while the stream is down. */
export const RECONNECT_MAX_MS = 3000;
/** How long the short waits hold; after that the client's own back-off. */
export const RECONNECT_SHORT_FOR_MS = 10 * 60_000;
/** The client's own first wait (`reconnectDelayMs`), which it doubles with each failed try. */
export const CLIENT_FIRST_DELAY_MS = 1000;

/** The app's wait before the next try, after `failures` failed tries in a row. */
export function reconnectDelay(failures: number): number {
  return Math.min(CLIENT_FIRST_DELAY_MS * 2 ** failures, RECONNECT_MAX_MS);
}

/**
 * Follows the stream's states and says, at each `reconnecting` (one per failed
 * try), what to set as the client's `reconnectDelayMs` so that the wait it is
 * about to start (`reconnectDelayMs * 2 ** failures`) is {@link reconnectDelay}.
 * Null for the other states, which end a stretch of failures.
 */
export function reconnectPacer(clock: Clock = realClock): (state: StreamState) => number | null {
  let failures = 0;
  let downSince: number | null = null;
  return (state) => {
    if (state !== 'reconnecting') {
      failures = 0;
      downSince = null;
      return null;
    }
    downSince ??= clock.now();
    const short = clock.now() - downSince < RECONNECT_SHORT_FOR_MS && failures < 1000;
    const base = short ? reconnectDelay(failures) / 2 ** failures : CLIENT_FIRST_DELAY_MS;
    failures += 1;
    return base;
  };
}

/**
 * Follows the tab's visibility and says when it calls for a catch-up: the
 * tab comes back after at least `HIDDEN_CATCH_UP_MS` hidden.
 */
export function visibilityCatchUp(clock: Clock = realClock, hiddenNow = false): (visible: boolean) => boolean {
  let hiddenAt: number | null = hiddenNow ? clock.now() : null;
  return (visible) => {
    if (!visible) {
      hiddenAt ??= clock.now();
      return false;
    }
    const catchUp = hiddenAt !== null && clock.now() - hiddenAt >= HIDDEN_CATCH_UP_MS;
    hiddenAt = null;
    return catchUp;
  };
}

// ─── The page's one polite status region (PLAN.md 5.5.4) ────────────────────
//
// The pill, the live notice, the threshold-met line and the points line speak
// through one region (components/shared/LiveStatus.tsx), politely, at most one
// message per burst: what is said is the last message once the page has been
// quiet for a second (or after three seconds of steady change). The catch-up
// line is never said; a failed write is said by its own assertive alert.

/** Quiet time that ends a burst of messages. */
export const SAY_BURST_MS = 1000;
/** The longest a message waits while messages keep coming. */
export const SAY_MAX_WAIT_MS = 3000;
// Emptied this long before the same words are said again, so a screen reader reads them again.
const SAY_AGAIN_GAP_MS = 100;

export interface StatusVoice {
  /** Asks for `message` to be said; within a burst only the last one is. */
  say(message: string): void;
  /** What the region holds now. */
  current(): string;
  /** Called whenever `current()` changes. Returns a function that stops it. */
  subscribe(listener: () => void): () => void;
}

export function statusVoice(clock: Clock = realClock): StatusVoice {
  let said = '';
  let next: string | null = null;
  let timer: unknown = null;
  let burstFrom = 0;
  const listeners = new Set<() => void>();
  const tell = (text: string) => {
    said = text;
    for (const listener of [...listeners]) listener();
  };
  const speak = () => {
    timer = null;
    const message = next;
    next = null;
    if (!message) return;
    if (message !== said) {
      tell(message);
      return;
    }
    tell('');
    clock.later(() => tell(message), SAY_AGAIN_GAP_MS);
  };
  return {
    say(message) {
      next = message;
      const now = clock.now();
      if (timer === null) burstFrom = now;
      else clock.cancel(timer);
      timer = clock.later(speak, Math.max(0, Math.min(SAY_BURST_MS, burstFrom + SAY_MAX_WAIT_MS - now)));
    },
    current: () => said,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The page's region: what LiveStatusRegion shows and every live message goes through. */
export const pageStatus: StatusVoice = statusVoice();
