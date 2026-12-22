import { useCallback, useEffect, useEffectEvent, useState } from 'react';

export interface Loaded<T> {
  /** The last answer for these `deps`; undefined until there is one. Kept while reading again. */
  data: T | undefined;
  /** Why the last read failed; undefined while reading again. */
  error: unknown;
  loading: boolean;
  /** Reads again, for example after a write. */
  reload: () => void;
}

interface Run {
  deps: readonly unknown[];
  /** Counts the changes of `deps`: an answer for other deps is never shown. */
  group: number;
  /** Counts the reads. */
  n: number;
}

interface Answer<T> { group: number; n: number; data: T | undefined; failed: boolean; error: unknown }

const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

/**
 * A screen's async read: runs `fn` at first, when `deps` change, and on
 * `reload`. An answer that comes after the screen closed or after a newer read
 * began is dropped. `deps` must hold everything `fn` reads that can change.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: readonly unknown[]): Loaded<T> {
  const [run, setRun] = useState<Run>({ deps, group: 0, n: 0 });
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  if (!same(run.deps, deps)) setRun({ deps, group: run.group + 1, n: run.n + 1 });

  const start = useEffectEvent(async () => fn());
  const { group, n } = run;

  useEffect(() => {
    let current = true;
    start()
      .then((data) => {
        if (current) setAnswer({ group, n, data, failed: false, error: undefined });
      })
      .catch((error: unknown) => {
        console.error('[Pilot] could not read', error);
        if (!current) return;
        setAnswer((last) => ({ group, n, data: last?.group === group ? last.data : undefined, failed: true, error }));
      });
    return () => { current = false; };
  }, [group, n]);

  const reload = useCallback(() => setRun((r) => ({ ...r, n: r.n + 1 })), []);

  const loading = answer?.n !== n;
  return {
    data: answer?.group === group ? answer.data : undefined,
    error: !loading && answer?.failed ? answer.error ?? new Error('unknown') : undefined,
    loading,
    reload,
  };
}
