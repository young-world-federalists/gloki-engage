// A node limits unsigned reads per client address: a burst of 20, then 10 a
// second (ibc-go, docs/api.md "Limits"). A page asks for many things at once,
// and several people may share one address. This gate keeps one browser
// inside the limit, so its reads wait their turn here instead of being
// refused there, and when the node does refuse one (someone else on the same
// address used the allowance) every waiting read of that node holds back
// together instead of each trying again alone.

/** Kept under the node's own numbers, to leave room for a second tab or a neighbour. */
export const GATE = { burst: 14, perSecond: 8, atOnce: 6, pauseMs: 1200, tries: 7 } as const;

interface Gate {
  tokens: number;
  filledAt: number;
  running: number;
  waiting: (() => void)[];
  pausedUntil: number;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface GateClock {
  now: () => number;
  later: (run: () => void, ms: number) => ReturnType<typeof setTimeout>;
  random: () => number;
}

const wallClock: GateClock = { now: () => Date.now(), later: (run, ms) => setTimeout(run, ms), random: () => Math.random() };

/** True for the node's two refusals of a public read under load. */
export function isBusy(err: unknown): boolean {
  return /too many public reads|busy with public reads/.test(err instanceof Error ? err.message : String(err));
}

/** A set of gates, one per node. */
export function readGates(clock: GateClock = wallClock) {
  const gates = new Map<string, Gate>();

  function pump(g: Gate): void {
    const now = clock.now();
    g.tokens = Math.min(GATE.burst, g.tokens + ((now - g.filledAt) / 1000) * GATE.perSecond);
    g.filledAt = now;
    while (g.waiting.length > 0 && now >= g.pausedUntil && g.running < GATE.atOnce && g.tokens >= 1) {
      g.tokens -= 1;
      g.running += 1;
      g.waiting.shift()!();
    }
    if (g.waiting.length === 0 || g.timer || g.running >= GATE.atOnce) return;
    const forToken = g.tokens >= 1 ? 0 : ((1 - g.tokens) / GATE.perSecond) * 1000;
    const wait = Math.max(g.pausedUntil - now, forToken, 20);
    g.timer = clock.later(() => {
      g.timer = null;
      pump(g);
    }, wait);
  }

  /**
   * Runs `read` against `node` when its turn comes. A read that has had no
   * answer after READ_MS gives up its place, so a node that hangs a few
   * requests does not hold up every other read of it. A read the node refuses
   * as busy goes back in line, after a pause that holds every read of that
   * node; any other failure is the caller's.
   */
  return async function gated<T>(node: string, read: () => Promise<T>): Promise<T> {
    let g = gates.get(node);
    if (!g) {
      g = { tokens: GATE.burst, filledAt: clock.now(), running: 0, waiting: [], pausedUntil: 0, timer: null };
      gates.set(node, g);
    }
    const gate = g;
    for (let attempt = 1; ; attempt++) {
      await new Promise<void>((go) => {
        gate.waiting.push(go);
        pump(gate);
      });
      try {
        return await withinTime(read(), READ_MS);
      } catch (err) {
        if (!isBusy(err) || attempt >= GATE.tries) throw err;
        // The address's allowance is spent: spend none of ours until the node has refilled some.
        gate.tokens = 0;
        gate.filledAt = clock.now();
        gate.pausedUntil = Math.max(gate.pausedUntil, clock.now() + GATE.pauseMs * attempt * (0.75 + clock.random() / 2));
      } finally {
        gate.running -= 1;
        pump(gate);
      }
    }
  };
}

/** How long one read may hold its place in line. */
const READ_MS = 60_000;

function withinTime<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The node did not answer in time')), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
