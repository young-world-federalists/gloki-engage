// Which invite this person said yes to, by tapping "Join the round". Kept for
// this tab only, so that the tap survives signing in and giving a name. An
// invite that was only opened is never in here: a link alone joins nobody.
const KEY = 'gloki.pilot.invite.tapped';
let tapped: string | null = null;

export function noteTapped(code: string): void {
  tapped = code;
  try { sessionStorage.setItem(KEY, code); } catch { /* kept in memory, which lasts until a reload */ }
}

export function wasTapped(code: string): boolean {
  if (tapped === code) return true;
  try { return sessionStorage.getItem(KEY) === code; } catch { return false; }
}

export function forgetTapped(): void {
  tapped = null;
  try { sessionStorage.removeItem(KEY); } catch { /* nothing was kept */ }
}
