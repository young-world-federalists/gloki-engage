// Back from an issue page lands on the feed where the person left it (W1-H).
//
// `<body>` is what scrolls in this app (html and body are 100% tall), so the
// browser's own scroll restoration, which works on the window, does nothing.
// A card notes, as it is opened, which card it was and where on the screen it
// stood, under the feed's history entry; when that entry comes back (Back or
// Forward, a POP) and the feed shows its list, the same card is put at the same
// place and focused, so a keyboard or screen reader user goes on from it.
// Kept in sessionStorage: per tab, and it survives a reload of the issue page.
// Used once, and only on the page it was noted on: every tab's first entry has the
// same key, so a reload of a feed would jump to a card opened earlier.
import { useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router-dom';

const STORE = 'gloki.feedSpots';
const KEEP = 30;
/** How long the feed is given to fill its cards after Back, while the card is held in place. */
const SETTLE_MS = 5000;
/** The person takes over with any of these. */
const TAKES_OVER = ['touchstart', 'pointerdown', 'wheel', 'keydown'] as const;

interface Spot {
  /** The feed's own address. */
  path: string;
  issueId: string;
  /** The card's top, from the top of the screen. */
  top: number;
  /** How far the page was scrolled, if the card is not found again. */
  y: number;
}

/** The attribute a card carries (IssueCard), for finding it again. */
const CARD_ATTRIBUTE = 'data-issue-card';

const scrolled = (): number => document.body.scrollTop || document.documentElement.scrollTop || window.scrollY || 0;

function scrollTo(y: number): void {
  document.body.scrollTop = y;
  document.documentElement.scrollTop = y;
}

function readSpots(): Record<string, Spot> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, Spot>) : {};
  } catch {
    return {};
  }
}

function keepSpots(spots: Record<string, Spot>): void {
  try {
    sessionStorage.setItem(STORE, JSON.stringify(spots));
  } catch {
    // A browser that keeps nothing opens the feed at its top.
  }
}

/** Called by a card as it is opened: notes it under the history entry being left. */
export function rememberFeedSpot(issueId: string, card: Element): void {
  // React Router keeps the entry's key in the history state; the first entry of a tab has none.
  const key = (window.history.state as { key?: string } | null)?.key ?? 'default';
  const spots = Object.entries(readSpots()).filter(([k]) => k !== key).slice(-(KEEP - 1));
  spots.push([key, { path: window.location.pathname, issueId, top: card.getBoundingClientRect().top, y: scrolled() }]);
  keepSpots(Object.fromEntries(spots));
}

/**
 * Puts the feed back where it was when the person comes back to it. `ready`:
 * the list is on screen (a feed whose list is in the store shows it at once).
 */
export function useFeedReturn(ready: boolean): void {
  const { key } = useLocation();
  const navigationType = useNavigationType();
  const restored = useRef('');

  useLayoutEffect(() => {
    if (!ready || navigationType !== NavigationType.Pop || restored.current === key) return;
    const spot = readSpots()[key];
    if (!spot || spot.path !== window.location.pathname) return;

    // The list is often still short here: cards fill their lines after their reads, and above the card
    // that moves it. So it is put back again on every frame until the time is up or the person does
    // anything themselves.
    let frame = 0;
    let focused = false;
    const until = performance.now() + SETTLE_MS;
    const stop = () => {
      cancelAnimationFrame(frame);
      TAKES_OVER.forEach((type) => window.removeEventListener(type, finish, true));
    };
    // Done for this history entry. (A clean-up alone does not say so: React may run the effect again.)
    const finish = () => {
      restored.current = key;
      const { [key]: _used, ...rest } = readSpots();
      void _used;
      keepSpots(rest);
      stop();
    };
    const place = () => {
      const card = Array.from(document.querySelectorAll<HTMLElement>(`[${CARD_ATTRIBUTE}]`)).find(
        (el) => el.getAttribute(CARD_ATTRIBUTE) === spot.issueId,
      );
      if (!card) {
        scrollTo(spot.y);
      } else {
        const off = card.getBoundingClientRect().top - spot.top;
        if (Math.abs(off) >= 1) scrollTo(scrolled() + off);
        if (!focused) card.focus({ preventScroll: true });
        focused = true;
      }
      if (performance.now() < until) frame = requestAnimationFrame(place);
      else finish();
    };
    TAKES_OVER.forEach((type) => window.addEventListener(type, finish, { capture: true, passive: true }));
    place();
    return stop;
  }, [ready, navigationType, key]);
}
