// iPhone and iPad: put the page back to the full screen after a keyboard or a
// date picker closes (26 Dec 2026).
//
// In the home screen web app, WebKit can keep measuring the page for the
// smaller screen it had while the keyboard or picker was up: the bottom bar
// floats above a blank band and the whole app looks padded until it is quit.
// iOS 26 can also leave the visible area out of step with the page in Safari.
// A synchronous `display: none` and back on the root element makes WebKit
// measure the screen again; nothing is painted in between, so nothing
// flickers. Scroll positions are put back afterwards.
//
// It runs only on iOS, only when no field still has the keyboard, and only
// when the screen is measured smaller than it was.

const EDITABLE = 'input, textarea, select, [contenteditable="true"]';
/** Pixels of difference that count as a stuck screen, not rounding. */
const SLACK = 4;
/** After focus leaves a field: the keyboard takes about a third of a second to go. */
const CHECKS_MS = [150, 600];

function isIos(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    /iP(hone|ad|od)/.test(nav.userAgent) ||
    // iPadOS asks for desktop pages and calls itself a Mac.
    (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
  );
}

function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}

function editing(): boolean {
  const active = document.activeElement;
  return active instanceof HTMLElement && active.matches(EDITABLE);
}

/** The tallest the page has been at each width (a turn of the phone changes both). */
const tallest = new Map<number, number>();

function note(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (height > (tallest.get(width) ?? 0)) tallest.set(width, height);
}

function stuck(): boolean {
  const viewport = window.visualViewport;
  // Pinched in: the visible area is smaller on purpose.
  if (viewport && Math.abs(viewport.scale - 1) > 0.01) return false;
  if (viewport && viewport.height < window.innerHeight - SLACK) return true;
  // In Safari the toolbar changes the height on purpose; only the web app has a fixed screen.
  return isStandalone() && window.innerHeight < (tallest.get(window.innerWidth) ?? 0) - SLACK;
}

function remeasure(): void {
  const root = document.documentElement;
  const x = window.scrollX;
  const y = window.scrollY;
  // A sheet may still be open with its own scroll: keep every place as it was.
  const scrolled: Array<[Element, number, number]> = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (el.scrollTop || el.scrollLeft) scrolled.push([el, el.scrollTop, el.scrollLeft]);
  }
  const before = root.style.display;
  root.style.display = 'none';
  void root.offsetHeight; // lay out now, with nothing shown
  root.style.display = before;
  void root.offsetHeight;
  for (const [el, top, left] of scrolled) {
    el.scrollTop = top;
    el.scrollLeft = left;
  }
  window.scrollTo(x, y);
}

function check(): void {
  if (editing() || !stuck()) return;
  remeasure();
}

let timers: number[] = [];

function afterFocusLeaves(): void {
  timers.forEach((id) => window.clearTimeout(id));
  timers = CHECKS_MS.map((ms) => window.setTimeout(check, ms));
}

let installed = false;

/** Call once at start. Does nothing outside iOS. */
export function healViewportOnIos(): void {
  if (installed || typeof window === 'undefined' || !isIos()) return;
  installed = true;
  note();
  window.addEventListener('resize', note);
  document.addEventListener('focusout', (e) => {
    if (e.target instanceof HTMLElement && e.target.matches(EDITABLE)) afterFocusLeaves();
  });
}
