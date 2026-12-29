// A tap on a notice while the app is open: the service worker focuses the window
// and says which page to show (public/push-sw.js).
import { pushOffered } from './config.ts';

/** An issue's own address, as `issuePath` makes it (components/initiative/IssueCard.links.ts), or home. */
const PATH = /^\/(initiative\/[^/?#]+\/0x[0-9a-fA-F]{40}\/[^/?#]+\/0x[0-9a-fA-F]{64})?$/;

/** The page a message asks for, or null when it is not one of ours. */
export function openedPath(data: unknown): string | null {
  const message = data as { type?: unknown; path?: unknown } | null;
  if (message?.type !== 'gloki-push-open' || typeof message.path !== 'string') return null;
  return PATH.test(message.path) ? message.path : null;
}

export function listenForOpen(navigate: (path: string) => void): () => void {
  if (!pushOffered() || typeof navigator === 'undefined' || !navigator.serviceWorker) return () => {};
  const onMessage = (event: MessageEvent) => {
    // Only this site's own worker: some browsers leave `origin` empty for its messages.
    const script = (event.source as ServiceWorker | null)?.scriptURL;
    if (!script || new URL(script).origin !== window.location.origin) return;
    if (event.origin && event.origin !== window.location.origin) return;
    const path = openedPath(event.data);
    if (!path) return;
    // This page was too busy to answer in time, and the worker has opened the address in another way:
    // going there now as well could lose what the person typed here.
    const until = (event.data as { until?: unknown }).until;
    if (typeof until === 'number' && Date.now() > until) return;
    // Tells the worker that a page is here and shows it; without an answer in time it opens the address itself.
    // A worker from an earlier build sends no port.
    event.ports?.[0]?.postMessage(true);
    navigate(path);
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  navigator.serviceWorker.startMessages();
  return () => navigator.serviceWorker.removeEventListener('message', onMessage);
}
