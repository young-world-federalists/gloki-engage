// Gloki on the home screen (26 Dec 2026). Pure, but for the functions marked "in the browser".
//
// On an iPhone or iPad a home screen icon is a web app with storage of its own: what the
// person keeps in Safari (their sign-in, a waiting invitation, a community's ballot paper) is
// not in the icon, and the other way round. So the sign-in page suggests the icon before an
// account exists on this device, and the icon, opened for the first time, takes the
// invitation as a pasted link. Sources, checked 26 December 2026:
// - "Storage shared with Browser: no"; only login cookies are copied into the app (iOS 17.2):
//   https://firt.dev/notes/pwa-ios/ and https://bugs.webkit.org/show_bug.cgi?id=181849
// - Since iOS 26 every site added to the home screen opens as a web app unless the person turns
//   "Open as Web App" off: https://webkit.org/?p=16993 (News from WWDC25)
// - Chrome on iPhone adds to the home screen from iOS 16.4, with Share in its address bar.
// On Android an icon runs in the browser it came from and shares its storage, so there the icon
// is only a shortcut and may be added at any time.
import { inAppBrowser } from '../services/pilot/inAppBrowser.ts';
import { openedLinkKind } from './openedLink.ts';
import { agentToAsk } from './vouchRequest.ts';

/**
 * Where this page runs, as far as the home screen goes:
 * - `iphone`: a browser on an iPhone or iPad, not the icon (`browser` says which, for the words);
 * - `installed`: opened from the home screen icon (any system);
 * - `android`: a browser on Android;
 * - `other`: a computer, or a chat app's own browser (the sign-in page has its own hint for that).
 */
export type HomeScreenPlace =
  | { kind: 'iphone'; browser: 'safari' | 'chrome' | 'other' }
  | { kind: 'installed' }
  | { kind: 'android' }
  | { kind: 'other' };

/** An iPhone or iPad, whichever browser it is. A Mac has no touch screen; an iPad that says it is one has. */
const isApplePhone = (userAgent: string, touchPoints: number): boolean =>
  /\((?:iPhone|iPad|iPod)/.test(userAgent) || (/\(Macintosh/.test(userAgent) && touchPoints > 1);

/** This device's own, for calls that do not name it (0 outside a browser). */
const touchPointsHere = (): number => (typeof navigator === 'undefined' ? 0 : (navigator.maxTouchPoints ?? 0));

/**
 * `standalone`: `matchMedia('(display-mode: standalone)')` or iOS's `navigator.standalone`.
 * `touchPoints`: `navigator.maxTouchPoints`, which tells an iPad that calls itself a Mac from a Mac.
 */
export function homeScreenPlace(userAgent: string, standalone: boolean, touchPoints = 0): HomeScreenPlace {
  if (standalone) return { kind: 'installed' };
  if (inAppBrowser(userAgent) !== null) return { kind: 'other' };
  if (isApplePhone(userAgent, touchPoints)) {
    const browser = /\bCriOS\//.test(userAgent)
      ? 'chrome'
      : /\b(?:FxiOS|EdgiOS|OPiOS|OPT|DuckDuckGo|YaBrowser)\//.test(userAgent)
        ? 'other'
        : 'safari';
    return { kind: 'iphone', browser };
  }
  if (/\bAndroid\b/.test(userAgent)) return { kind: 'android' };
  return { kind: 'other' };
}

/** Which password manager usually keeps a passkey made here, for one line on the sign-in page. */
export function passkeyKeeper(place: HomeScreenPlace, userAgent: string, touchPoints = touchPointsHere()): 'apple' | 'google' | null {
  if (place.kind === 'iphone') return 'apple';
  if (place.kind === 'android') return 'google';
  if (place.kind === 'installed') {
    if (isApplePhone(userAgent, touchPoints)) return 'apple';
    if (/\bAndroid\b/.test(userAgent)) return 'google';
  }
  return null;
}

/** A phone or tablet, a chat app's own browser there included: the node's page opens over Gloki, not as a window behind it. */
export const onPhone = (place: HomeScreenPlace, userAgent: string, touchPoints = touchPointsHere()): boolean =>
  place.kind === 'iphone' || place.kind === 'android' || isApplePhone(userAgent, touchPoints) || /\bAndroid\b/.test(userAgent);

/**
 * The address inside this site that a pasted text points at (path, query and fragment), or null.
 * Only a link to this very site counts: `origin` and `base` are the page's own
 * (`location.origin`, `import.meta.env.BASE_URL`). A message copied from a chat, with words
 * around the link, works too; trailing punctuation is left off.
 */
export function siteLinkIn(text: string, origin: string, base: string): string | null {
  if (text.length > 4000) return null;
  const found = /https?:\/\/[^\s<>"'«»]+/.exec(text);
  if (!found) return null;
  let url: URL;
  try {
    url = new URL(found[0].replace(/[.,;:!?)\]]+$/, ''));
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  const root = base.replace(/\/$/, '');
  if (root && url.pathname !== root && !url.pathname.startsWith(`${root}/`)) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * The page's own address when a link to something inside brought the person here (an issue, a
 * community, a result, or a verified person's page to ask for a vouch), or null. An invitation is
 * not among them: the sign-in page hands that one over itself, with its key. The address is
 * returned as it stands, what follows the "#" included.
 */
export function linkToCarry(href: string, base: string): string | null {
  const url = new URL(href);
  if (openedLinkKind(url.pathname, base)) return href;
  const asks = url.pathname === `${base.replace(/\/$/, '')}/identity/verification/request`;
  return asks && agentToAsk(url.searchParams.get('ask') ?? '') ? href : null;
}

// ─── In the browser ─────────────────────────────────────────────────────────

/** This page, now. */
export function currentPlace(): HomeScreenPlace {
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return homeScreenPlace(navigator.userAgent, standalone, navigator.maxTouchPoints ?? 0);
}

const STAY_KEY = 'gloki.homeScreen';

/** The person chose to keep using this browser, not an icon: the suggestion is not shown again here. */
export function staysInBrowser(): boolean {
  try {
    return localStorage.getItem(STAY_KEY) === 'browser';
  } catch {
    return false;
  }
}

export function chooseBrowser(): void {
  try {
    localStorage.setItem(STAY_KEY, 'browser');
  } catch {
    /* storage blocked: the card shows again next time, which does no harm */
  }
}

/**
 * Whether this browser has been used for an account before. Someone who signed in here keeps
 * their ballot papers here, so the icon (a fresh start) is not suggested to them. The sign-in
 * page writes this only once a sign-in has worked: a press alone made no account.
 */
export function signedInHereBefore(): boolean {
  try {
    return localStorage.getItem('serverUrlHistory') !== null;
  } catch {
    return false;
  }
}
