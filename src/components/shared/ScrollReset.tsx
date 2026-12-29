import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router-dom';
import { toPageTop } from '../../utils/pageTop';
import { feedHasPlace, heldPlace, holdAt, letGo, NO_KEY, note, placeOf, save, scrolled } from './pagePlaces';

/** A conversation goes to its newest message by itself. */
const opensAtItsEnd = (pathname: string): boolean => /^\/identity\/messages\/(?!settings\b)./.test(pathname);

/** Gloki itself was loaded again by Back or Forward (from another site, say). */
const cameBack = (): boolean =>
  (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'back_forward';

/**
 * A new page opens at its top; Back and Forward (a POP) open a page where it was
 * left. `<body>` scrolls and stays from page to page, so the browser does neither.
 * A feed left by a card is put back by IssueCard.scroll.ts, and an address with a
 * `#` names its own place the first time. Stands before the routes, so a page that
 * scrolls to a section as it opens does so after this.
 */
export default function ScrollReset(): null {
  const { key, pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const entry = key === NO_KEY ? `${NO_KEY} ${pathname}${hash}` : key;
  const last = useRef<{ pathname: string; hash: string; entry: string } | null>(null);

  useLayoutEffect(() => {
    const before = last.current;
    if (before?.entry === entry) return;
    last.current = { pathname, hash, entry };
    // The same page under a new entry (its address was tidied, say): it stands where it stood.
    if (before?.pathname === pathname) {
      // A new `#` leads to a place of its own.
      if (before.hash !== hash) letGo();
      note(entry, heldPlace() ?? scrolled());
      return;
    }
    letGo();
    if (navigationType !== NavigationType.Pop) {
      if (!hash) toPageTop();
      return;
    }
    // The app starting is a POP too: a reload or an address opened afresh starts at the top.
    if (!before && !cameBack()) return;
    if (opensAtItsEnd(pathname) || feedHasPlace(key)) return;
    const y = placeOf(entry);
    if (y) holdAt(y);
    else if (y === 0 || !hash) toPageTop();
  }, [key, entry, pathname, hash, navigationType]);

  useLayoutEffect(() => {
    // Noted as the person scrolls: when the address changes, the next page is already drawn.
    const onScroll = ({ target }: Event) => {
      const isPage = target === document || target === document.body || target === document.documentElement;
      if (isPage && last.current && heldPlace() === null) note(last.current.entry, scrolled());
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('pagehide', save);
      letGo();
      last.current = null;
    };
  }, []);
  return null;
}
