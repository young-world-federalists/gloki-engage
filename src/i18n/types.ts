export type Locale = 'en' | 'fr' | 'sw';

/** Flat, dot-namespaced key → string map, e.g. { 'common.close': 'Close' }. */
export type Dictionary = Record<string, string>;

/** Interpolation values for `{placeholder}` tokens in a string. */
export type Vars = Record<string, string | number>;

/** The inline English forms of a count, for `tn()`. `{n}` in a form is the count. */
export interface PluralForms {
  one: string;
  other: string;
  /** Used for 0 instead of `other`, when given. */
  zero?: string;
}
