// Chrome and Edge (Android, computers) offer to add a site to the home screen through a
// `beforeinstallprompt` event, fired once soon after the page loads. Kept here so a button
// later on can open that offer with one tap. Safari has no such event: on an iPhone the person
// adds the icon from the Share menu (components/identity/HomeScreenFirst.tsx).
// The manifest must say `"display": "standalone"` and have 192 and 512 pixel icons for Chrome
// to fire it (public/manifest.webmanifest).

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let offer: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** Called once, before the app renders (main.tsx). */
export function watchInstallPrompt(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Keep the browser's own bar from showing at a moment of its choosing; the app offers it.
    e.preventDefault();
    offer = e as InstallPromptEvent;
    tell();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    tell();
  });
}

export const canInstall = (): boolean => offer !== null;

/** Opens the browser's own "Add to home screen" question. True when the person said yes. */
export async function install(): Promise<boolean> {
  const event = offer;
  if (!event) return false;
  offer = null;
  tell();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

/** For a component: called when the offer comes or goes. Returns the unsubscribe. */
export function onInstallChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
