// What the app does when the site was published again while a page was open.
//
// A publish replaces every file of the app, and the old files are gone at once.
// A page that was opened before then asks for a file that no longer exists the
// next time it needs a new part (another page, the ballot code, the PDF): the
// part does not load, and nothing on the page says why. Vite reports that as
// `vite:preloadError` on the window.
//
// The same event also comes when nothing was published: with no signal, or when one
// request was dropped. So a failed part is not proof of a new version. The app first
// asks the site for its own index.html (the same request for everyone, to the site
// and to no node) and compares the script it names with the one this page runs.
//
// The rules here:
// - Reload once, by itself, only when the site answers, has a newer version, the
//   page on the screen is the part that did not load (ErrorBoundary says so), and
//   nothing would be lost by it. Never a second time within five minutes.
// - Reloading throws away text that was typed and not yet sent, and cuts off a write
//   on its way, so then the person gets a notice with a button instead
//   (components/shared/UpdateNotice.tsx) and chooses the moment. The same notice shows
//   when only a small part did not load, or when a reload was just tried.
// - With no answer from the site, never reload: the browser would replace the app
//   with its own error page. The person is told about the connection and gets a button.
//
// The first load of a page has its own, smaller guard in index.html (the app's
// code has not arrived then, so it cannot be this file). Both share RELOADED_KEY and
// the rules above: change them together.

/** Where the time of the last reload for an update is kept, for this tab only. */
const RELOADED_KEY = 'gloki.reloadedForUpdate';
/** A second reload within this time is left to the person. */
const RELOAD_AGAIN_AFTER_MS = 5 * 60 * 1000;
/** How long the site may take to say which version it has. */
const ASK_SITE_MS = 10_000;

/**
 * 'checking': a part did not load and the site is being asked. 'offline': it did not
 * answer. 'stale': it has a newer version. 'current': it has this page's version.
 */
type UpdateState = 'current' | 'checking' | 'offline' | 'reloading' | 'stale';
type SiteAnswer = 'newer' | 'same' | 'none';

/** The decision, apart from the browser, so that it can be read alone. */
export function decide(input: { lastReloadAt: number | null; now: number; unsentText: boolean; writing: boolean }): 'reload' | 'ask' {
  if (input.unsentText || input.writing) return 'ask';
  if (input.lastReloadAt === null) return 'reload';
  return input.now - input.lastReloadAt > RELOAD_AGAIN_AFTER_MS ? 'reload' : 'ask';
}

/** The module scripts an index.html names, as paths. */
export function scriptsIn(html: string): string[] {
  const tags = html.match(/<script\b[^>]*>/gi) ?? [];
  return tags
    .filter((tag) => /\btype=["']?module\b/i.test(tag))
    .map((tag) => /\bsrc=["']([^"']+)["']/i.exec(tag)?.[1])
    .filter((src): src is string => src !== undefined);
}

/**
 * What the site's index.html says about this page's own scripts. A page that names no
 * script is not the app (a hotspot's sign-in page, say): that is no answer.
 */
export function compareVersions(html: string, own: readonly string[]): SiteAnswer {
  const theirs = scriptsIn(html);
  if (theirs.length === 0 || own.length === 0) return 'none';
  return theirs.some((src) => own.includes(src)) ? 'same' : 'newer';
}

let state: UpdateState = 'current';
/** The site is known to have a newer version. Stays true until the page is reloaded. */
let newer = false;
/** The page on the screen is a part that did not load. */
let pageMissing = false;
/** Text was typed when a part did not load, though its field may be gone since. */
let textAtRisk = false;
/** Writes on their way to a node. */
let writes = 0;
let asking: Promise<SiteAnswer> | null = null;
/** The errors of parts that did not load, to tell them from a fault in the app. */
const missing = new WeakSet<object>();
const listeners = new Set<() => void>();
/** Fields the person has typed in since the page opened. */
const typedIn = new Set<Element>();

const textOf = (el: Element): string =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : (el.textContent ?? '');

/** True while a field the person typed in is still on the page with text in it. */
export function hasUnsentText(): boolean {
  for (const el of typedIn) {
    if (!el.isConnected) typedIn.delete(el);
    else if (textOf(el).trim() !== '') return true;
  }
  return false;
}

function lastReloadAt(): number | null | 'unknown' {
  try {
    const raw = sessionStorage.getItem(RELOADED_KEY);
    const at = raw === null ? NaN : Number(raw);
    return Number.isFinite(at) ? at : null;
  } catch {
    return 'unknown'; // storage is blocked: a loop could not be stopped, so never reload by itself
  }
}

function set(next: UpdateState) {
  if (state === next) return;
  state = next;
  listeners.forEach((l) => l());
}

async function askSite(): Promise<SiteAnswer> {
  if (navigator.onLine === false) return 'none';
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ASK_SITE_MS);
  try {
    const reply = await fetch(import.meta.env.BASE_URL, { cache: 'no-store', credentials: 'omit', signal: stop.signal });
    if (!reply.ok) return 'none';
    const own = [...document.querySelectorAll('script[type="module"][src]')].map((el) => el.getAttribute('src') ?? '');
    return compareVersions(await reply.text(), own);
  } catch {
    return 'none';
  } finally {
    clearTimeout(timer);
  }
}

/** Asks the site once, however many parts failed together, and shows the outcome. */
function check(): Promise<SiteAnswer> {
  if (asking) return asking;
  set('checking');
  asking = askSite().then((answer) => {
    asking = null;
    if (answer === 'newer') newer = true;
    if (answer === 'none') set('offline');
    else if (!newer) set('current');
    else if (pageMissing) reloadOrAsk();
    else set('stale');
    return answer;
  });
  return asking;
}

/** The site answered with a newer version, and the page on the screen did not load. */
function reloadOrAsk() {
  if (state === 'reloading') return;
  const last = lastReloadAt();
  const unsentText = textAtRisk || hasUnsentText();
  if (last === 'unknown' || decide({ lastReloadAt: last, now: Date.now(), unsentText, writing: writes > 0 }) === 'ask') return set('stale');
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return set('stale');
  }
  set('reloading');
  window.location.reload();
}

function onMissingFile(event: Event) {
  const error = (event as Event & { payload?: unknown }).payload;
  if (typeof error === 'object' && error !== null) missing.add(error);
  if (state === 'reloading') return;
  textAtRisk = hasUnsentText() || (pageMissing && textAtRisk);
  void check();
}

/** True for the error of a part that did not load, not of a fault in the app. */
export const isMissingPart = (error: unknown): boolean => typeof error === 'object' && error !== null && missing.has(error);

/**
 * ErrorBoundary: the page itself did not load. Asks the site again if the answer is not
 * on its way: a part that failed once fails at once the next time, with no new event.
 */
export function onPageMissing(): void {
  pageMissing = true;
  if (state !== 'reloading') void check();
}
/** ErrorBoundary: the person went back to a page that is there. */
export function onPageBack(): void {
  pageMissing = false;
}

/**
 * For a small part the page works without: `lazy(() => import('./Hint').catch(orNothing))`
 * draws nothing when the part does not load, and the page stays. Typed `never`, so
 * that the part keeps its own props where it is used.
 */
export const orNothing = () => ({ default: () => null }) as never;

/** A write is on its way to a node: the page is not reloaded by itself until it ends. */
export function writeStarted(): void {
  writes += 1;
}
export function writeEnded(): void {
  writes = Math.max(0, writes - 1);
}

/** Secret ballots being made or handed to the ballot boxes on this page. */
let ballots = 0;
/** While a ballot is on its way, the browser asks before the page is closed or reloaded by hand. */
function holdPage(event: BeforeUnloadEvent) {
  event.preventDefault();
  // Older browsers show the question only when this is set.
  event.returnValue = '';
}

/**
 * A secret ballot is being made or sent (castSecretVote). Until it ends the page is never
 * reloaded, by itself or by "Reload the page", and the browser asks before the person
 * closes or reloads it: a reload then would cut the ballot off with nothing on the screen
 * to say so (release test, 31 December 2026, S1-T3-5).
 */
export function ballotStarted(): void {
  ballots += 1;
  writeStarted();
  if (ballots === 1 && typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('beforeunload', holdPage);
  listeners.forEach((l) => l());
}
export function ballotEnded(): void {
  if (ballots === 0) return;
  ballots -= 1;
  writeEnded();
  if (ballots === 0 && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('beforeunload', holdPage);
  listeners.forEach((l) => l());
}
/** True while a secret ballot is on its way from this page. */
export const sendingBallot = (): boolean => ballots > 0;

/** Called once, before the app is drawn (main.tsx). */
export function watchForUpdate(): void {
  // The original error still reaches whoever asked for the file: no preventDefault.
  window.addEventListener('vite:preloadError', onMissingFile);
  document.addEventListener(
    'input',
    (event) => {
      const el = event.target;
      if (el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable)) typedIn.add(el);
      else if (el instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'file', 'color'].includes(el.type)) typedIn.add(el);
    },
    true,
  );
}

export const updateState = (): UpdateState => state;
export function onUpdateState(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
/** True once the site is known to have a newer version than this page. */
export const isOutOfDate = (): boolean => newer;

/**
 * The person's own press on "Reload the page". Reloads only if the site answers, so
 * nobody is left on the browser's error page; false when it did not.
 */
export async function reloadNow(): Promise<boolean> {
  // A ballot on its way is not cut off: the notice says to wait for it.
  if (ballots > 0) return false;
  const answer = await (asking ?? askSite());
  if (answer === 'none') {
    set('offline');
    return false;
  }
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    /* storage blocked: reload all the same, the person asked */
  }
  window.location.reload();
  return true;
}
