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
// The first load of a page has its own, smaller guard in index.html (the app's
// code has not arrived then, so it cannot be this file). Both share RELOADED_KEY.
// Nothing here reads or sends anything: it is the browser's own reload.

/** Where the time of the last reload for an update is kept, for this tab only. */
const RELOADED_KEY = 'gloki.reloadedForUpdate';
/** A second reload within this time is left to the person. */
const RELOAD_AGAIN_AFTER_MS = 5 * 60 * 1000;

type UpdateState = 'current' | 'reloading' | 'stale';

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

function onMissingFile() {
  if (state === 'reloading') return;
  const last = lastReloadAt();
  const choice = last === 'unknown' ? 'ask' : decide({ lastReloadAt: last, now: Date.now(), unsentText: hasUnsentText() });
  if (choice === 'ask') return set('stale');
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return set('stale');
  }
  set('reloading');
  window.location.reload();
}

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
/** The person's own press on "Reload the page". */
export function reloadNow(): void {
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    /* storage blocked: reload all the same, the person asked */
  }
  window.location.reload();
}
