// Counts: picking the right form of a sentence for a number. Pure (no import of
// ./index, which reads the build mode), so Node's test runner can read it.
import type { Dictionary, Locale, PluralForms, Vars } from './types.ts';

/** Replace `{name}` tokens. Unknown tokens are left visible as `{name}`. */
export function interpolate(str: string, vars?: Vars): string {
  if (!vars) return str;
  return str.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

/**
 * `one` or `other` for this number in this language. French counts 0 as `one`;
 * English and Swahili do not. Every other category (French `many` for millions)
 * is read as `other`.
 */
function category(locale: Locale, n: number): 'one' | 'other' {
  return new Intl.PluralRules(locale).select(n) === 'one' ? 'one' : 'other';
}

/**
 * Translate a sentence that carries a count. In the active language: `key.zero`
 * (only when n is 0), then `key.one` or `key.other` by that language's rules,
 * then `key.other`, then `key.many`. When the language has none of these, the
 * inline English form, chosen by English rules: a French rule never picks an
 * English sentence. `{n}` is filled in; `vars.n` replaces it (a formatted number).
 */
export function translatePlural(
  dict: Dictionary,
  locale: Locale,
  key: string,
  n: number,
  en: PluralForms,
  vars?: Vars,
): string {
  const found =
    (n === 0 ? dict[`${key}.zero`] : undefined) ??
    dict[`${key}.${category(locale, n)}`] ??
    dict[`${key}.other`] ??
    dict[`${key}.many`];
  const english = n === 0 && en.zero !== undefined ? en.zero : en[category('en', n)];
  return interpolate(found ?? english, { n, ...vars });
}
