// The language to start in. Pure, so Node's test runner can read it.
import type { Locale } from './types.ts';

const KNOWN: readonly string[] = ['en', 'fr', 'sw'] satisfies Locale[];

/**
 * What the person chose, when they have chosen; else the first of the browser's
 * languages that the app speaks, regional variants included (`fr-CD`, `sw-KE`);
 * else English.
 */
export function startLocale(chosen: string | null, browserLanguages: readonly string[] = []): Locale {
  if (chosen !== null && KNOWN.includes(chosen)) return chosen as Locale;
  const spoken = browserLanguages.map((tag) => tag.toLowerCase().split(/[-_]/)[0]).find((language) => KNOWN.includes(language));
  return (spoken as Locale | undefined) ?? 'en';
}
