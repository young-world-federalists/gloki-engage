import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router-dom';
import { toPageTop } from '../../utils/pageTop';

/**
 * A new page opens at its top. `<body>` scrolls and stays from page to page, so
 * without this the next page kept the last one's place. Not on Back or Forward
 * (a POP: IssueCard.scroll.ts puts a feed back where it was), nor for an address
 * with a `#`, which names its own place. Stands before the routes, so a page that
 * scrolls to a section as it opens does so after this.
 */
export default function ScrollReset(): null {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const last = useRef(pathname);
  useLayoutEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    if (navigationType === NavigationType.Pop || hash) return;
    toPageTop();
  }, [pathname, hash, navigationType]);
  return null;
}
