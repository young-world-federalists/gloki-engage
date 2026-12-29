// Test support: runs one hook under Node without a page. Stands in for the
// five React hooks useSecretVote uses (state, refs, memo, effects with their
// dependencies and clean-ups). A test file registers it in React's place:
//   registerHooks({ resolve: (s, c, next) => (s === 'react' ? { url: <this file>, shortCircuit: true } : next(s, c)) });
/* eslint-disable react-hooks/exhaustive-deps -- these are the hooks */
type Slot = { v?: unknown; set?: (next: unknown) => void; deps?: unknown[]; off?: (() => void) | void };
interface Root { slots: Slot[]; at: number; effects: (() => void)[]; schedule: () => void }
let now: Root | null = null;
const same = (a?: unknown[], b?: unknown[]) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const slot = (make: () => Slot): Slot => (now!.slots[now!.at++] ??= make());

export function useState(first: unknown) {
  const root = now!;
  const s = slot(() => ({ v: typeof first === 'function' ? (first as () => unknown)() : first }));
  s.set ??= (next) => {
    const v = typeof next === 'function' ? (next as (v: unknown) => unknown)(s.v) : next;
    if (!Object.is(v, s.v)) { s.v = v; root.schedule(); }
  };
  return [s.v, s.set];
}
export const useRef = (v: unknown) => slot(() => ({ v: { current: v } })).v;
export function useMemo(f: () => unknown, deps: unknown[]) {
  const s = slot(() => ({}));
  if (!same(s.deps, deps)) { s.v = f(); s.deps = deps; }
  return s.v;
}
export const useCallback = (f: unknown, deps: unknown[]) => useMemo(() => f, deps);
export function useEffect(f: () => (() => void) | void, deps?: unknown[]) {
  const s = slot(() => ({}));
  if (!same(s.deps, deps)) { s.deps = deps; now!.effects.push(() => { s.off?.(); s.off = f(); }); }
}

/** Runs `hook` and keeps running it as its state changes. `value` is what it last returned. */
export function mount<T>(hook: () => T): { value: T; unmount: () => void } {
  let dirty = false;
  let off = false;
  const root: Root = { slots: [], at: 0, effects: [], schedule: () => { if (!dirty) { dirty = true; queueMicrotask(render); } } };
  const out = { value: undefined as T, unmount: () => { off = true; root.slots.forEach((s) => s.off?.()); } };
  function render() {
    dirty = false;
    if (off) return;
    root.at = 0;
    root.effects = [];
    now = root;
    out.value = hook();
    now = null;
    root.effects.forEach((run) => run());
  }
  render();
  return out;
}
