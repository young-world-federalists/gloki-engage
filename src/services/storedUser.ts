/** Who this browser keeps signed in: their agent id and their node. */
export interface StoredUser {
  publicKey: string;
  serverUrl: string;
}

/** Reads the text kept under `user`; null when it names no one. */
export function parseStoredUser(text: string | null): StoredUser | null {
  try {
    const user = JSON.parse(text ?? 'null') as Partial<StoredUser> | null;
    return user && typeof user.publicKey === 'string' && typeof user.serverUrl === 'string' && user.publicKey && user.serverUrl
      ? { publicKey: user.publicKey, serverUrl: user.serverUrl }
      : null;
  } catch {
    return null;
  }
}

/** The signed-in identity this browser keeps, or null: none, a broken entry, or storage that is blocked. */
export function readStoredUser(): StoredUser | null {
  try {
    return parseStoredUser(localStorage.getItem('user'));
  } catch {
    return null;
  }
}

/**
 * Written and removed at once when a sign-out has deleted the app's key in this
 * browser. Only a tab on the sign-in page listens: it prepared that key, and signing
 * in with it would leave nothing for the next load to resume.
 */
export const KEY_FORGOTTEN_KEY = 'gloki.keyForgotten';
