// S42 — the one place the build mode is read.
//
// `npm run build:beta` (and `npm run dev:beta`) set VITE_APP_MODE=beta. Every
// other script is the demo, exactly as before. The beta is the network, not
// the pipeline (Eston + Ouri, 15 Oct 2026): sign-up, a key, people who know
// you vouching for you, one shared forum. Everything else stays in the bundle
// and is hidden behind this flag — nothing is deleted.
type AppMode = 'demo' | 'beta';

const BUILT_AS_BETA = import.meta.env.VITE_APP_MODE === 'beta';

/**
 * A private switch to the full app on a beta build, for this browser only.
 * The beta writes the key as 'false' on first load, so it shows up in DevTools
 * (Application → Local Storage); set it to 'true' and reload for the full app.
 * Read once at startup: the mode never changes while the app runs. Not access
 * control — it only hides parts of the app.
 */
const FULL_APP_KEY = 'gloki.fullApp';

/**
 * A link someone sent from the full app: an invitation to a community, a
 * member's page with a request to be let in, a community or an issue. The beta
 * hides all of these, so such a link turns this browser to the full app
 * (Eston and Ouri, 22 Dec 2026: an invited person could not see the community
 * until they ran a line in the browser's console).
 */
function openedFullAppLink(): boolean {
  try {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    const path = window.location.pathname.slice(base.length);
    if (path.startsWith('/identity/join') && new URLSearchParams(window.location.search).has('invite')) return true;
    return /^\/(community|initiative|mandate)\//.test(path);
  } catch {
    return false;
  }
}

function fullAppOverride(): boolean {
  if (!BUILT_AS_BETA) return false;
  try {
    if (openedFullAppLink()) {
      localStorage.setItem(FULL_APP_KEY, 'true');
      return true;
    }
    const value = localStorage.getItem(FULL_APP_KEY);
    if (value === null) {
      localStorage.setItem(FULL_APP_KEY, 'false');
      return false;
    }
    return value === 'true';
  } catch {
    return false;
  }
}

const APP_MODE: AppMode = BUILT_AS_BETA && !fullAppOverride() ? 'beta' : 'demo';

if (BUILT_AS_BETA && APP_MODE === 'demo') {
  console.info(`[AppMode] beta build running as the full app (${FULL_APP_KEY} = true)`);
}

/** True in the beta trim. Components read this flag; nothing else reads the env. */
export const isBeta = APP_MODE === 'beta';

/**
 * S43 — the language switcher is hidden in the beta (Eston, 2026-10-23: "drop the
 * languages for now"). English only in the test; fr/sw stay in the bundle and the
 * demo keeps its switcher. Flip this back to show it in the beta again.
 */
export const SHOW_LANGUAGES = !isBeta;
