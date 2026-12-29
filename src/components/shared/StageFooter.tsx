import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, LayoutList, Users } from 'lucide-react';
import { useT } from '../../i18n';
import { toPageTop } from '../../utils/pageTop';
import { heldPlace } from './pagePlaces';
import { issuesPath } from './issuesStage';
import styles from './StageFooter.module.scss';

// The app's three main sections (Eston, 26 Dec 2026: he liked the home page but
// could not find it again, and the four stage tabs filled the bar with one list
// cut four ways). A bottom bar on phones and tablets, a rail on the left from
// 1024px. The four stages are browsed on the Issues page itself (StageFeedView).

type Section = 'home' | 'issues' | 'communities';

function sectionOf(pathname: string): Section | null {
  if (pathname === '/') return 'home';
  if (/^\/(stage|initiative|mandate)(\/|$)/.test(pathname)) return 'issues';
  if (/^\/(community|create-community)(\/|$)/.test(pathname)) return 'communities';
  if (/^\/identity\/(communities|join|hidden)(\/|$)/.test(pathname)) return 'communities';
  return null;
}

// How far the page must move in one direction before the bar goes or comes back,
// and how near the top it always shows.
const SCROLL_STEP = 8;
const ALWAYS_NEAR_TOP = 64;

/**
 * On a phone the bar slides away while the reader scrolls down and comes back as
 * soon as they scroll up, reach the top or the end of the page, change page, or
 * move the keyboard focus into it (the CSS keeps it in place while it holds keyboard
 * focus; a tapped tab keeps focus too, and does not count).
 * The desktop rail never moves.
 */
function useTuckOnScroll(pathname: string): boolean {
  // The page the bar was tucked away on: a new page shows it again by itself.
  const [tuckedOn, setTuckedOn] = useState<string | null>(null);
  const here = useRef(pathname);
  useEffect(() => {
    here.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const setTucked = (tuck: boolean) => setTuckedOn(tuck ? here.current : null);
    // Which element scrolls the page differs (index.scss gives html and body a height,
    // so in some browsers body scrolls, in others the document): listen to both, and
    // ignore any other scroller inside the page (a strip, a dialog).
    const pageScroller = (target: EventTarget | null): Element | null => {
      if (target === document) return document.scrollingElement ?? document.documentElement;
      if (target === document.body || target === document.documentElement) return target as Element;
      return null;
    };
    let lastY = 0;
    let frame = 0;
    let scroller: Element | null = null;
    const update = () => {
      frame = 0;
      if (!scroller) return;
      const y = scroller.scrollTop;
      const end = scroller.scrollHeight - scroller.clientHeight;
      const moved = y - lastY;
      // Back puts a page where it was left: the person did not scroll, so the bar stays.
      if (heldPlace() !== null || y <= ALWAYS_NEAR_TOP || y >= end - SCROLL_STEP) {
        setTucked(false);
        lastY = y;
      } else if (Math.abs(moved) >= SCROLL_STEP) {
        setTucked(moved > 0);
        lastY = y;
      }
    };
    const onScroll = (event: Event) => {
      const el = pageScroller(event.target);
      if (!el) return;
      // A page starts at the top; only a switch from one scroller to the other starts again where it stands.
      if (scroller && el !== scroller) lastY = el.scrollTop;
      scroller = el;
      if (!frame) frame = requestAnimationFrame(update);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return tuckedOn === pathname;
}

const StageFooter: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const t = useT();
  const tucked = useTuckOnScroll(pathname);

  // The bar's real height (it grows with the text size and the safe area), for
  // what has to stand on top of it: the box to write a message in.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = bar.current;
    if (!nav || typeof ResizeObserver === 'undefined') return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty('--gloki-bar-height', `${nav.offsetHeight}px`));
    // The border box: the safe area is padding, and can change when the phone turns.
    observer.observe(nav, { box: 'border-box' });
    return () => {
      observer.disconnect();
      root.style.removeProperty('--gloki-bar-height');
    };
  }, [pathname]);

  // Hide on the first-run onboarding flow — its stepper frames the journey on its own.
  if (pathname.startsWith('/welcome')) return null;
  // A pilot round has no stages to browse (docs/PILOT.md): its pages show their own three steps.
  if (/^\/(round|rounds|invite|result|create-round)(\/|$)/.test(pathname)) return null;

  const current = sectionOf(pathname);
  // An issue page keeps the bottom of a phone for its own vote bar, and shows its
  // own five steps; below 1024 px the bar is not shown there (CSS).
  const onIssue = pathname.startsWith('/initiative/');

  // The tab of the page the person is on goes to its top, and adds no step to the history.
  const open = (path: string) => (path === pathname ? toPageTop() : navigate(path));
  const tabs: { id: Section; label: string; icon: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>; go: () => void }[] = [
    { id: 'home', label: t('nav.tab.home', 'Home'), icon: Home, go: () => open('/') },
    { id: 'issues', label: t('nav.tab.issues', 'Issues'), icon: LayoutList, go: () => open(issuesPath()) },
    { id: 'communities', label: t('nav.tab.communities', 'Communities'), icon: Users, go: () => open('/identity/communities') },
  ];

  return (
    <nav
      ref={bar}
      className={`${styles.footer} ${onIssue ? styles.onIssue : ''} ${tucked ? styles.tucked : ''}`}
      aria-label={t('nav.main', 'Main sections')}
    >
      <div className={styles.tabs}>
        {tabs.map((tab) => {
          const isActive = tab.id === current;
          return (
            <button
              key={tab.id}
              type="button"
              className={`${styles.tab} ${isActive ? styles.active : ''}`}
              onClick={tab.go}
              aria-current={isActive ? 'page' : undefined}
            >
              <tab.icon size={20} aria-hidden />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default StageFooter;
