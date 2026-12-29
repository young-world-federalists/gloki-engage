import { useEffect } from 'react';

/** The browser's title while a page is shown, translated; plain "Gloki" (index.html) comes back after it. Null leaves it alone. */
export function usePageTitle(title: string | null): void {
  useEffect(() => {
    if (!title) return;
    // A moment later: the app writes its own title when the language changes, after this effect.
    const timer = window.setTimeout(() => { document.title = title; }, 0);
    return () => {
      window.clearTimeout(timer);
      document.title = 'Gloki';
    };
  }, [title]);
}
