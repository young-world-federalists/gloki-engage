import { sanitizeExternalUrl } from './urlSafety.ts';

// A citation attached to a solution, review, draft, or comment: an http(s) URL
// with an optional human label. Stored additively alongside the legacy
// `evidence: string[]` shape — a plain string is treated as a bare-URL source.
export interface SourceLink {
  url: string;
  label?: string;
}

const MAX_SOURCES = 5;
const MAX_LABEL = 120;
/** The longest link a form takes. A longer one is named, never cut: half a link opens the wrong page or none. */
export const SOURCE_URL_MAX = 2000;

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * A link as typed, as a web address: "https://" is added when it names no
 * scheme. Null when it is not one: only http and https, no spaces, no user name
 * (an email address is not a link), and a host that ends like a site's name
 * ("1.5" does not) or is localhost. A numeric address counts only when typed
 * in full with its scheme.
 */
export function webAddress(typed: string): string | null {
  const trimmed = typed.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const hasScheme = SCHEME.test(trimmed) && !/^[^/:]+:\d/.test(trimmed);
  try {
    const url = new URL(hasScheme ? trimmed : `https://${trimmed}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.username || url.password) return null;
    const host = url.hostname;
    const named = /^([a-z0-9_-]+\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host);
    const numeric = hasScheme && /^\d+(\.\d+){3}$/.test(host) && trimmed.includes(`//${host}`);
    return host === 'localhost' || named || numeric ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Why a source as typed cannot be posted. `noLink`: a label with no link. */
export type SourceProblem = 'notAddress' | 'tooLong' | 'noLink';

/** What is wrong with one typed source, or null: nothing is, or its row is empty. */
export function sourceProblem(typed: string, label = ''): SourceProblem | null {
  const trimmed = typed.trim();
  if (!trimmed) return label.trim() ? 'noLink' : null;
  if (trimmed.length > SOURCE_URL_MAX) return 'tooLong';
  return webAddress(trimmed) ? null : 'notAddress';
}

/**
 * The one check every form makes before it posts sources. Older builds show
 * nothing for a stored source that is not a link, so such words cannot be kept
 * as plain text: with anything in `bad`, post nothing and let `SourcesInput`
 * say it at the row (its `attempt`). Empty rows are skipped.
 */
export function checkSources(rows: readonly SourceLink[]): { sources: SourceLink[]; bad: number[] } {
  const bad = rows.flatMap((r, i) => (sourceProblem(r.url, r.label) ? [i] : []));
  return { sources: bad.length > 0 ? [] : normalizeSources(rows), bad };
}

// Normalise arbitrary stored/entered source data into a clean SourceLink[]:
// accepts `string | { url, label? }` items, keeps only http(s) URLs (sanitised;
// one without its scheme gets https),
// trims labels, drops empties, and caps the count. Safe for both read (render)
// and write (contract payload) paths.
export function normalizeSources(raw: unknown): SourceLink[] {
  if (!Array.isArray(raw)) return [];
  const out: SourceLink[] = [];
  for (const item of raw) {
    let rawUrl: string | undefined;
    let rawLabel: string | undefined;
    if (typeof item === 'string') {
      rawUrl = item;
    } else if (item && typeof item === 'object') {
      const rec = item as { url?: unknown; label?: unknown };
      if (typeof rec.url === 'string') rawUrl = rec.url;
      if (typeof rec.label === 'string') rawLabel = rec.label;
    }
    if (!rawUrl) continue;
    const url = sanitizeExternalUrl(rawUrl) ?? webAddress(rawUrl);
    if (!url) continue;
    const label = rawLabel?.trim().slice(0, MAX_LABEL) || undefined;
    out.push(label ? { url, label } : { url });
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}
