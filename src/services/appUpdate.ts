// What the app does when the site was published again while a page was open.
//
// A publish replaces every file of the app, and the old files are gone at once.
// A page that was opened before then asks for a file that no longer exists the
// next time it needs a new part (another page, the ballot code, the PDF): the
// part does not load, and nothing on the page says why. Vite reports that as
// `vite:preloadError` on the window.
//
// The rule here: reload once, by itself, when nothing would be lost by it.
// Reloading throws away text that was typed and not yet sent, so a page with
// such text is never reloaded for the person: they get a notice with a button
// (components/shared/UpdateNotice.tsx) and choose the moment. The same notice
// shows when a reload has just been tried and did not help, so a page can never
// reload in a loop.
//
// The same event comes when the connection dropped (29 Dec 2026): a reload would then
// end on the browser's own error page, and nothing was published. So the site is asked
// first. While it does not answer, the page is never reloaded; when it answers with the
// version that is already open, the notice speaks of the connection, not of an update.
//
// The first load of a page has its own, smaller guard in index.html (the app's
// code has not arrived then, so it cannot be this file). Both share RELOADED_KEY.
// Nothing here sends anything about the person: it asks for the site's own first page, the same for everyone.

/** Where the time of the last reload for an update is kept, for this tab only. */
const RELOADED_KEY = 'gloki.reloadedForUpdate';
/** A second reload within this time is left to the person. */
const RELOAD_AGAIN_AFTER_MS = 5 * 60 * 1000;
/** No answer from the site within this time counts as no connection. */
const ANSWER_WITHIN_MS = 8 * 1000;

/** `checking`: a part did not load and the site is being asked. `offline`: it did not load, and nothing says there is an update. */
type UpdateState = 'current' | 'checking' | 'reloading' | 'stale' | 'offline';

/** The decision, apart from the browser, so that it can be read alone. */
function decide(input: { lastReloadAt: number | null; now: number; unsentText: boolean }): 'reload' | 'ask' {
  if (input.unsentText) return 'ask';
  if (input.lastReloadAt === null) return 'reload';
  return input.now - input.lastReloadAt > RELOAD_AGAIN_AFTER_MS ? 'reload' : 'ask';
}

let state: UpdateState = 'current';
const listeners = new Set<() => void>();
/** Fields the person has typed in since the page opened. */
const typedIn = new Set<Element>();

const textOf = (el: Element): string =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : (el.textContent ?? '');

/** True while a field the person typed in is still on the page with text in it. */
function hasUnsentText(): boolean {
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

/**
 * Asks the site for its first page: `none` when it does not answer, `same` when it still serves
 * the version that is open here (its first page names the same script), else `new`.
 */
async function askSite(): Promise<'none' | 'same' | 'new'> {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), ANSWER_WITHIN_MS);
  try {
    const answer = await fetch(import.meta.env.BASE_URL, { cache: 'no-store', signal: giveUp.signal });
    if (!answer.ok) return 'none';
    const page = await answer.text();
    const script = document.querySelector('script[type="module"][src]')?.getAttribute('src');
    return script && page.includes(script) ? 'same' : 'new';
  } catch {
    return 'none';
  } finally {
    clearTimeout(timer);
  }
}

let asking = false;

async function onMissingFile() {
  if (state === 'reloading' || asking) return;
  asking = true;
  // Read now as well: the part that failed may take the page, and its fields, away meanwhile.
  const typedBefore = hasUnsentText();
  if (state === 'current') set('checking');
  const site = await askSite();
  asking = false;
  if (site === 'none') return set('offline');
  const notice = site === 'new' ? 'stale' : 'offline';
  const last = lastReloadAt();
  const unsentText = typedBefore || hasUnsentText();
  const choice = last === 'unknown' ? 'ask' : decide({ lastReloadAt: last, now: Date.now(), unsentText });
  if (choice === 'ask') return set(notice);
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return set(notice);
  }
  set('reloading');
  window.location.reload();
}

/** Called once, before the app is drawn (main.tsx). */
export function watchForUpdate(): void {
  // The original error still reaches whoever asked for the file: no preventDefault.
  window.addEventListener('vite:preloadError', () => void onMissingFile());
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
/**
 * The person's own press on "Reload the page". Without a connection nothing is reloaded
 * (the page would be lost): false, and the notice says so.
 */
export async function reloadNow(): Promise<boolean> {
  if ((await askSite()) === 'none') {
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
