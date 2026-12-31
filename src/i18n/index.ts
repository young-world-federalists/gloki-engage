import { createContext, useContext, useMemo } from 'react';
import type { Dictionary, Locale, PluralForms, Vars } from './types';
import en from './en';
import fr from './fr';
import sw from './sw';
import { pilotFr, pilotSw } from './pilot';
import { pathwayFr, pathwaySw } from './pathway';
import { councilFr, councilSw } from './council';
import { peopleFr, peopleSw } from './people';
import { interpolate, translatePlural } from './plural';
import { startLocale } from './browserLocale';

export type { Locale, Vars } from './types';

/** Available locales, in switcher order. Labels resolve through `t(labelKey)`. */
export const LOCALES: { code: Locale; labelKey: string }[] = [
  { code: 'en', labelKey: 'lang.en' },
  { code: 'fr', labelKey: 'lang.fr' },
  { code: 'sw', labelKey: 'lang.sw' },
];

/**
 * French puts a space before ? ! : ; » % and after «. A normal space there lets a line start
 * with ":" on a narrow screen, so it becomes a no-break space, once, when the dictionary loads.
 * `fr.ts` keeps normal spaces, which are easier to type and to review. A ":" followed by "//"
 * (a web address) is left alone. The files use two apostrophes; the screen shows one: ’.
 */
function frenchSpacing(dict: Dictionary): Dictionary {
  const out: Dictionary = {};
  for (const key of Object.keys(dict)) {
    out[key] = dict[key].replace(/ (?=[?!;»%]|:(?!\/\/))/g, '\u00a0').replace(/« /g, '«\u00a0').replace(/(\p{L})'(?=[\p{L}{«])/gu, '$1’');
  }
  return out;
}

// The pilot round's, the issue pathway's, the council plan's and the people pages'
// strings live in their own files (src/i18n/pilot/, pathway/, council/, people/), merged here.
const DICTS: Record<Locale, Dictionary> = {
  en,
  fr: frenchSpacing({ ...fr, ...pilotFr, ...pathwayFr, ...councilFr, ...peopleFr }),
  sw: { ...sw, ...pilotSw, ...pathwaySw, ...councilSw, ...peopleSw },
};

export const STORAGE_KEY = 'gloki.locale';

/**
 * Read the persisted locale outside React (for class components / pre-provider
 * code such as ErrorBoundary). When storage is blocked or empty: the browser's
 * language where the app speaks it, else English. That one is not stored, so
 * only a choice the person makes is remembered.
 * Components inside the tree should use `useI18n().locale` instead.
 */
export function getStoredLocale(): Locale {
  let chosen: string | null = null;
  try {
    chosen = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* localStorage unavailable: nothing was chosen */
  }
  return startLocale(chosen, navigator.languages);
}

/**
 * Framework-agnostic translate. Lookup order:
 *   active locale → English → inline default → the key itself.
 * The key-as-last-resort means a missing string is visible, never a crash.
 */
export function translate(locale: Locale, key: string, defaultValue?: string, vars?: Vars): string {
  const raw = DICTS[locale]?.[key] ?? DICTS.en[key] ?? defaultValue ?? key;
  return interpolate(raw, vars);
}

/** `t('namespace.key', 'English default', { vars })`. */
export type TFunction = (key: string, defaultValue?: string, vars?: Vars) => string;

/** `tn('namespace.key', count, { one: '1 vote', other: '{n} votes' }, { vars })`. */
export type TnFunction = (key: string, n: number, en: PluralForms, vars?: Vars) => string;

// One function per language, so `tn` keeps its identity like `t` does.
function tnFor(locale: Locale): TnFunction {
  return (key, n, forms, vars) => translatePlural(DICTS[locale], locale, key, n, forms, vars);
}
const TN: Record<Locale, TnFunction> = { en: tnFor('en'), fr: tnFor('fr'), sw: tnFor('sw') };

export interface I18nContextValue {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: TFunction;
}

export const I18nContext = createContext<I18nContextValue | null>(null);
// The provider is in I18nProvider.tsx.

export function useI18n(): I18nContextValue & { tn: TnFunction } {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used within <I18nProvider>');
  return useMemo(() => ({ ...ctx, tn: TN[ctx.locale] }), [ctx]);
}

/** Convenience hook returning just the `t` function. */
export function useT(): TFunction {
  return useI18n().t;
}

/** Convenience hook returning just the `tn` function (sentences with a count). */
export function useTn(): TnFunction {
  return useI18n().tn;
}
