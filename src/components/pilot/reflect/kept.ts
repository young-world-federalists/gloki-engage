import { useMemo, useSyncExternalStore } from 'react';

// The research service keeps things in this browser and tells nobody when they
// change. The parts in this folder say so to each other here: a choice saved in
// one is seen by the others on the page at once, and in another tab too.
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Call after every write to the research service. */
export function keptChanged(): void {
  listeners.forEach((listener) => listener());
}

/** What `read` answers from this device, read again after every change. It must be plain data. */
export function useKept<T>(read: () => T): T {
  const text = useSyncExternalStore(subscribe, () => JSON.stringify(read()));
  return useMemo(() => JSON.parse(text) as T, [text]);
}
