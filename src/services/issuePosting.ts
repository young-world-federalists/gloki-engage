// An issue being posted, kept outside the form's page (29 Dec 2026).
//
// Posting takes seconds, up to a minute on a slow node, and the person may look
// elsewhere meanwhile. The page that comes back must know that its issue is still
// being posted, or a second press posts it twice; and a page that was left must
// not pull the person to the new issue. So the work runs here, one at a time per
// form. Its end goes to the form when it is on screen, else to `onAway`.
//
// Pure: no React, no reads (issuePosting.council.test.ts).

const running = new Set<string>();
const watchers = new Set<() => void>();
const forms = new Map<string, Set<(result: unknown) => void>>();

export const isPosting = (key: string): boolean => running.has(key);

/** Told whenever a posting starts or ends. */
export function watchPostings(told: () => void): () => void {
  watchers.add(told);
  return () => void watchers.delete(told);
}

/** The form `key` is on screen: it gets the end of its posting, also of one started before it was opened. */
export function attachForm<R>(key: string, onEnd: (result: R) => void): () => void {
  const end = onEnd as (result: unknown) => void;
  const here = forms.get(key) ?? new Set();
  forms.set(key, here.add(end));
  return () => {
    here.delete(end);
    if (here.size === 0 && forms.get(key) === here) forms.delete(key);
  };
}

/**
 * Runs `work` as the posting of `key`; false, and nothing runs, while one is under way.
 * `work` gives its failures as results: it must not throw.
 */
export function startPosting<R>(key: string, work: () => Promise<R>, onAway: (result: R) => void): boolean {
  if (running.has(key)) return false;
  running.add(key);
  const tell = () => { for (const told of [...watchers]) told(); };
  tell();
  void work()
    .then((result) => {
      const here = forms.get(key);
      if (here) for (const onEnd of [...here]) onEnd(result);
      else onAway(result);
    })
    .catch((err: unknown) => console.error('[issuePosting]', err))
    .finally(() => {
      running.delete(key);
      tell();
    });
  return true;
}
