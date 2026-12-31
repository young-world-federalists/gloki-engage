// The address of a node as a person types or pastes it, and the list of nodes this browser
// signed in on. Pure.

/** A host on this very machine, where a node runs without https (development). */
const LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\])$/;

/**
 * Whether the browser reads the host as it was typed. It takes `https://https://node.org` for a
 * host named "https", and turns a number (`123`, `1.5`) into an IP address: slips, which would
 * look like a node that does not answer. So does a full stop or comma left behind the address.
 */
function isPlainHost(url: URL, typed: string): boolean {
  const host = url.hostname;
  if (host.startsWith('[')) return true;
  if (host === 'http' || host === 'https' || !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/.test(host)) return false;
  return !/^\d+(?:\.\d+){3}$/.test(host) || typed.includes(host);
}

/**
 * The bare address of the node (`https://node.org`, or with its port), or null when the text is
 * no address. Everything after the host is dropped: the address goes into member lists, issues
 * and invitation links, and a link that names more than the bare address does not open.
 * An address typed without its scheme is https, or http on this machine.
 */
export function cleanNodeAddress(typed: string): string | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  const hasScheme = /^https?:/i.test(text) || text.includes('://');
  let url: URL;
  try {
    url = new URL(hasScheme ? text : `https://${text}`);
  } catch {
    return null;
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
  if (!isPlainHost(url, text)) return null;
  if (hasScheme) return url.origin;
  if (LOCAL.test(url.hostname)) return new URL(`http://${text}`).origin;
  // One bare word is a slip, not an address.
  return url.hostname.includes('.') ? url.origin : null;
}

/** The nodes kept in this browser (`serverUrlHistory`), clean and each once; none when what is stored is damaged. */
export function readNodeHistory(stored: string | null): string[] {
  let list: unknown;
  try {
    list = JSON.parse(stored ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const clean = list.map((entry) => (typeof entry === 'string' ? cleanNodeAddress(entry) : null));
  return [...new Set(clean.filter((entry): entry is string => entry !== null))];
}
