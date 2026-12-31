// Signing out and the browser's Back button (31 Dec 2026). An invitation's address, its key after the
// "#" included, stays in the tab's history, so after "Log out" one press on Back gave the next person
// at a shared browser an invitation that still let someone in.
//
// Gloki cannot reach into the entries behind the one on screen, but it can know one again when it is
// opened: each entry that shows an invitation is marked (in the entry's own state) with the last
// sign-out of this browser at that time. An entry whose mark is another one was opened before someone
// signed out here: its address is replaced by the start page before anything reads it. A link opened
// again is a new entry and works, so a person who signs out and comes back can use theirs.
//
// The key stays in the address until then on purpose: "open in browser" in a chat app, and a reload,
// carry the address and nothing else.
//
// Not in reach: the browser's own list of visited pages, and the message the link came in
// ("What Gloki keeps" says the first, components/identity/KeepsPage.tsx).
import { INVITE_PARAM } from './inviteMessage.ts';

/** The last sign-out of this browser, by any tab: a new value each time, only ever compared. */
const LAST_SIGN_OUT = 'gloki.lastSignOut';
/** The field of an entry's state that holds the mark. The router keeps fields it does not know when a page loads. */
const MARK = 'signOut';

/** A round's invitation, `/invite?i=…` (INVITE_PARAM in services/pilot/invite.ts, which pulls in more than this file needs). */
const ROUND_PARAM = 'i';

function lastSignOut(): string {
  try {
    return localStorage.getItem(LAST_SIGN_OUT) ?? '';
  } catch {
    return '';
  }
}

/** Whether an address of this site is one that opens an invitation, whatever it is worth. */
export function isInviteAddress(pathname: string, search: string): boolean {
  const params = new URLSearchParams(search);
  return (/\/identity\/join\/?$/.test(pathname) && params.has(INVITE_PARAM)) || (/\/invite\/?$/.test(pathname) && params.has(ROUND_PARAM));
}

/** Someone signed out: every invitation opened in this browser until now is put away (`checkInviteEntry`). */
export function noteSignOut(): void {
  try {
    localStorage.setItem(LAST_SIGN_OUT, `${Date.now()}.${Math.random().toString(36).slice(2)}`);
  } catch {
    /* storage blocked: no session outlives the page either */
  }
}

/**
 * The page's own history entry. One that shows an invitation is marked the first time; one marked
 * before the last sign-out loses its address and its state. True when that happened.
 * `base`: the site's base (`import.meta.env.BASE_URL`).
 */
export function checkInviteEntry(base: string): boolean {
  const { pathname, search } = window.location;
  if (!isInviteAddress(pathname, search)) return false;
  const state = window.history.state as Record<string, unknown> | null;
  const now = lastSignOut();
  const mark = state?.[MARK];
  if (mark === now) return false;
  if (mark === undefined) {
    window.history.replaceState({ ...state, [MARK]: now }, '');
    return false;
  }
  // The router's place in the history stays: "Back" on a page counts with it.
  const idx = state?.idx;
  window.history.replaceState(typeof idx === 'number' ? { idx } : null, '', `${base.replace(/\/$/, '')}/`);
  return true;
}

/**
 * Called once, before the app renders (main.tsx), so that it hears Back and Forward before the router
 * does. A sign-in page left open on an invitation in another tab, and a page the browser kept whole
 * and brings back, start afresh after a sign-out.
 */
export function watchInviteEntries(base: string): void {
  checkInviteEntry(base);
  const loadedAt = lastSignOut();
  window.addEventListener('popstate', () => { checkInviteEntry(base); });
  window.addEventListener('storage', (e) => {
    if (e.key === LAST_SIGN_OUT && checkInviteEntry(base)) window.location.reload();
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && lastSignOut() !== loadedAt) {
      checkInviteEntry(base);
      window.location.reload();
    }
  });
}
