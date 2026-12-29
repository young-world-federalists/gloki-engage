// The places ScrollReset puts pages back to.
// Where each page of this tab's history stood: how far it was scrolled, by history entry.
// Only numbers are kept, under one key, for this tab.
const STORE = 'gloki.pagePlaces';
const KEEP = 50;
/** Where IssueCard.scroll.ts keeps the card a feed was left at. A feed with one is put back there, not here. */
const FEED_STORE = 'gloki.feedSpots';
/** How long a page is given to fill after Back, while its place is held (as IssueCard.scroll.ts does). */
const SETTLE_MS = 5000;
/** The person takes over with any of these. */
const TAKES_OVER = ['touchstart', 'pointerdown', 'wheel', 'keydown'] as const;
/** The key React Router gives an entry it did not make: the first of a tab, or a plain `#` link. */
export const NO_KEY = 'default';

function stored(name: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(name) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const places = new Map<string, number>(
  Object.entries(stored(STORE)).filter((entry): entry is [string, number] => typeof entry[1] === 'number'),
);

let saving = 0;
export function save(): void {
  window.clearTimeout(saving);
  saving = 0;
  // An entry without a key of its own is not stored: a new address opened in this tab has the same one.
  const keep = [...places].filter(([entry]) => !entry.startsWith(NO_KEY));
  try {
    sessionStorage.setItem(STORE, JSON.stringify(Object.fromEntries(keep)));
  } catch {
    // Kept for as long as the page is open, then.
  }
}

export function note(entry: string, y: number): void {
  places.delete(entry);
  places.set(entry, Math.round(y));
  if (places.size > KEEP) places.delete(places.keys().next().value as string);
  if (!saving) saving = window.setTimeout(save, 250);
}

export const scrolled = (): number => document.body.scrollTop || document.documentElement.scrollTop;

/** The place being held after Back, while the page fills. */
let held: { y: number; stop: () => void } | null = null;

/** The place being put back now, if any: scrolling is then the app's, not the person's. */
export const heldPlace = (): number | null => held?.y ?? null;
export const letGo = (): void => held?.stop();

export function holdAt(y: number): void {
  let frame = 0;
  const until = performance.now() + SETTLE_MS;
  const stop = () => {
    held = null;
    cancelAnimationFrame(frame);
    TAKES_OVER.forEach((type) => window.removeEventListener(type, stop, true));
  };
  const place = () => {
    if (Math.abs(scrolled() - y) >= 1) {
      document.body.scrollTop = y;
      document.documentElement.scrollTop = y;
    }
    if (performance.now() < until) frame = requestAnimationFrame(place);
    else stop();
  };
  TAKES_OVER.forEach((type) => window.addEventListener(type, stop, { capture: true, passive: true }));
  held = { y, stop };
  place();
}

export const placeOf = (entry: string): number | undefined => places.get(entry);

/** Whether IssueCard.scroll.ts has a card to go back to for this history entry. */
export const feedHasPlace = (key: string): boolean => key in stored(FEED_STORE);
