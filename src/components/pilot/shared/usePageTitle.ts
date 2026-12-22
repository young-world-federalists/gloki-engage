import { useEffect } from 'react';
import { useT } from '../../../i18n';

/** The browser's title while a page is shown, translated; the app's own title comes back after it. Null leaves it alone. */
export function usePageTitle(title: string | null): void {
  const t = useT();
  const own = t('app.title', 'Gloki — Decentralized Self-Governance');
  useEffect(() => {
    if (!title) return;
    // A moment later: the app writes its own title when the language changes, after this effect.
    const timer = window.setTimeout(() => { document.title = title; }, 0);
    return () => {
      window.clearTimeout(timer);
      document.title = own;
    };
  }, [title, own]);
}
