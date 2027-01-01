// Signing out and the browser's Back button (31 Dec 2026). An invitation's address, its key after the
// "#" included, stays in the tab's history, so after "Log out" one press on Back gave the next person
// at a shared browser an invitation that still let someone in.
//
// Gloki cannot reach into the entries behind the one on screen, but it can know one again when it is
// opened. The browser keeps a random value that every sign-out replaces, and each entry that shows an
// invitation is marked (in the entry's own state) with the value of that time. An entry whose mark is
// another one was opened before someone signed out here: its address is replaced by the start page
// before anything reads it. A link opened again is a new entry and works, so a person who signs out
// and comes back can use theirs.
//
// A mark with no value to compare it with (site data cleared, or cleared by the browser when it
// closed) is treated the same way. Nobody can tell then whether someone signed out in between, the
// session and the waiting invitation are gone too, and the two mistakes are not equal: one costs a
// second tap on the link, the other lets a stranger in.
//
// Where an address has no file of its own, GitHub Pages answers with 404.html, which goes on to the app
// in a new entry without the state. It hands the mark over (this tab's `gloki.inviteMark`, taken off at
// once by the script in index.html), so no address depends on having a file. Change the three together.
//
// The key stays in the address until then on purpose: "open in browser" in a chat app, and a reload,
// carry the address and nothing else.
//
// Not in reach: the browser's own list of visited pages, and the message the link came in
// ("What Gloki keeps" says the first, components/identity/KeepsPage.tsx).
import { INVITE_PARAM } from './inviteMessage.ts';

/** A random value, a new one at each sign-out in any tab. It says nothing, is only ever compared, and goes nowhere. */
const LAST_SIGN_OUT = 'gloki.lastSignOut';
/** The field of an entry's state that holds the mark (public/404.html and index.html name it too). The router keeps fields it does not know when a page loads. */
const MARK = 'signOut';

/** A round's invitation, `/invite?i=…` (INVITE_PARAM in services/pilot/invite.ts, which pulls in more than this file needs). */
const ROUND_PARAM = 'i';

const newValue = (): string => crypto.getRandomValues(new Uint32Array(2)).join('');

/** This browser's value, made now if it has none; null when its storage takes nothing. */
function lastSignOut(): string | null {
  try {
    const kept = localStorage.getItem(LAST_SIGN_OUT);
    if (kept) return kept;
    localStorage.setItem(LAST_SIGN_OUT, newValue());
    return localStorage.getItem(LAST_SIGN_OUT);
  } catch {
    return null;
  }
}

/**
 * Whether an address of this site is one that opens an invitation, whatever it is worth. A community's
 * stands as `?invite=` or, like its key, after the "#" (`#invite=`); a round's as `?i=` alone.
 */
export function isInviteAddress(pathname: string, search: string, hash: string): boolean {
  const params = new URLSearchParams(search);
  if (/\/invite\/?$/.test(pathname)) return params.has(ROUND_PARAM);
  return /\/identity\/join\/?$/.test(pathname) && (params.has(INVITE_PARAM) || new URLSearchParams(hash.slice(1)).has(INVITE_PARAM));
}

/** Someone signed out: every invitation opened in this browser until now is put away (`checkInviteEntry`). */
export function noteSignOut(): void {
  try {
    localStorage.setItem(LAST_SIGN_OUT, newValue());
  } catch {
    // Full: nothing can be written, but the old value can go, and a mark without one is put away too.
    try {
      localStorage.removeItem(LAST_SIGN_OUT);
    } catch {
      /* storage blocked: no session outlives the page either */
    }
  }
}

/**
 * The page's own history entry. One that shows an invitation is marked the first time; one marked
 * before the last sign-out loses its address and its state. True when that happened.
 * `base`: the site's base (`import.meta.env.BASE_URL`).
 */
export function checkInviteEntry(base: string): boolean {
  const { pathname, search, hash } = window.location;
  if (!isInviteAddress(pathname, search, hash)) return false;
  const state = window.history.state as Record<string, unknown> | null;
  const now = lastSignOut();
  const mark = state?.[MARK];
  if (mark === undefined) {
    if (now !== null) window.history.replaceState({ ...state, [MARK]: now }, '');
    return false;
  }
  if (mark === now) return false;
  // The router's place in the history stays: "Back" on a page counts with it.
  const idx = state?.idx;
  window.history.replaceState(typeof idx === 'number' ? { idx } : null, '', `${base.replace(/\/$/, '')}/`);
  return true;
}

let keepers = 0;
/**
 * This page is not to be reloaded over a sign-out in another tab: a sign-in is running, or a session,
 * which has its own way to end (contexts/AuthContext.tsx). Returns a function that ends it.
 */
export function keepInvitePage(): () => void {
  keepers += 1;
  return () => { keepers -= 1; };
}

/**
 * Called once, before the app renders (main.tsx), so that it hears Back and Forward before the router
 * does. A sign-in page left open on an invitation in another tab, and a page the browser kept whole
 * and brings back, start afresh after a sign-out. `typed`: whether text on the page would be lost; then,
 * as while a sign-in runs, only the entry is replaced and the next load starts afresh.
 */
export function watchInviteEntries(base: string, typed: () => boolean): void {
  checkInviteEntry(base);
  const loadedAt = lastSignOut();
  window.addEventListener('popstate', () => { checkInviteEntry(base); });
  window.addEventListener('storage', (e) => {
    // Made where there was none: another tab's first load, not a sign-out.
    if (e.key !== LAST_SIGN_OUT || e.oldValue === null) return;
    if (checkInviteEntry(base) && keepers === 0 && !typed()) window.location.reload();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && lastSignOut() !== loadedAt) {
      checkInviteEntry(base);
      window.location.reload();
    }
  });
}
