// The problem's form (PLAN.md 5.2 W1-F, O3 3.4): what the start form and the
// edit sheet check before anything is sent, and the rules around the Problem
// step that the screens word. Pure: no React, no reads.
//
// - A link typed without "https://" gets it; one that still is not a web
//   address is named under its box, never sent.
// - The text can be edited until someone other than an author has answered
//   ("Second it" or "Not for me"): nobody seconds one text and finds another.
// - Seconders are named; "Not for me" never is.

/** The title becomes the mandate's title: one line. The counter shows from 100. */
export const TITLE_LIMIT = 120;
export const TITLE_COUNTER_FROM = 100;
/** "Why does this matter?" The counter shows from 1,800. */
export const TEXT_LIMIT = 2000;
export const TEXT_COUNTER_FROM = 1800;
/** Links an issue keeps. */
export const SOURCE_LIMIT = 5;

/** The form as typed. `sources` holds one box per link, empty ones included. */
export interface ProblemFormValue {
  title: string;
  text: string;
  sources: string[];
  countries: string[];
}

export const EMPTY_PROBLEM: ProblemFormValue = { title: '', text: '', sources: [''], countries: [] };

/** What an issue is written with: the contract's names (a real issue's title is `description`). */
export interface ProblemText {
  description: string;
  explanation: string;
  links: string[];
  countries: string[];
}

export interface ProblemCheck {
  /** Required fields left empty, in the form's order. */
  missing: ('title' | 'text')[];
  /** Indexes of `sources` boxes whose words are not a web address. */
  badSources: number[];
  /** What to send, when nothing is missing or wrong. */
  value: ProblemText | null;
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

/**
 * A link as typed, as a web address: "https://" is added when it names no
 * scheme. Null when it is not one: only http and https, a host with a dot in
 * it (or localhost), no spaces.
 */
export function webAddress(typed: string): string | null {
  const trimmed = typed.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const withScheme = SCHEME.test(trimmed) && !/^[^/:]+:\d/.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname;
    if (!host || (host !== 'localhost' && !host.includes('.')) || host.startsWith('.') || host.endsWith('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** The form checked: what is missing, which links are wrong, and what to send. */
export function checkProblem(form: ProblemFormValue): ProblemCheck {
  const title = form.title.trim().slice(0, TITLE_LIMIT);
  const text = form.text.trim().slice(0, TEXT_LIMIT);
  const missing: ('title' | 'text')[] = [];
  if (!title) missing.push('title');
  if (!text) missing.push('text');
  const badSources: number[] = [];
  const links: string[] = [];
  form.sources.forEach((typed, i) => {
    if (!typed.trim()) return;
    const url = webAddress(typed);
    if (!url) badSources.push(i);
    else if (!links.includes(url)) links.push(url);
  });
  const countries = [...new Set(form.countries.filter((c) => typeof c === 'string' && c))];
  const value = missing.length === 0 && badSources.length === 0
    ? { description: title, explanation: text, links: links.slice(0, SOURCE_LIMIT), countries }
    : null;
  return { missing, badSources, value };
}

/** The form for a text an issue already has (the edit sheet's start). */
export function formFromText(text: { title: string; text: string; sources: string[]; countries: string[] }): ProblemFormValue {
  return {
    title: text.title,
    text: text.text,
    sources: text.sources.length > 0 ? text.sources.slice(0, SOURCE_LIMIT) : [''],
    countries: [...text.countries],
  };
}

/** Whether two forms say the same once checked (an edit that changes nothing sends nothing). */
export function sameProblem(a: ProblemFormValue, b: ProblemFormValue): boolean {
  const x = checkProblem(a);
  const y = checkProblem(b);
  if (!x.value || !y.value) {
    return a.title === b.title && a.text === b.text
      && a.sources.join('\n') === b.sources.join('\n') && a.countries.join(' ') === b.countries.join(' ');
  }
  return x.value.description === y.value.description
    && x.value.explanation === y.value.explanation
    && x.value.links.join('\n') === y.value.links.join('\n')
    && [...x.value.countries].sort().join(' ') === [...y.value.countries].sort().join(' ');
}

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * Whether someone other than the issue's authors has answered the problem
 * ("Second it" or "Not for me"). From then on its text cannot be edited.
 */
export function answeredByOthers(votes: Record<string, string>, authors: readonly string[]): boolean {
  return Object.entries(votes).some(
    ([voter, vote]) => (vote === 'up' || vote === 'down') && !authors.some((a) => !!a && same(a, voter)),
  );
}

/** Who seconded, in the order the issue lists them, the reader first. Never who said "Not for me". */
export function seconders(votes: Record<string, string>, readerId?: string | null): string[] {
  const up = Object.entries(votes).filter(([, vote]) => vote === 'up').map(([voter]) => voter);
  if (!readerId) return up;
  const mine = up.filter((v) => same(v, readerId));
  return [...mine, ...up.filter((v) => !same(v, readerId))];
}

/**
 * Which seconders a sentence names, and how many it counts as "others": up to
 * three names when there are three or fewer, else two. A person with no name
 * to show (`nameOf` answers '') is counted, never named.
 */
export function namedAndOthers(ids: readonly string[], nameOf: (id: string) => string): { names: string[]; others: number } {
  const room = ids.length <= 3 ? 3 : 2;
  const names: string[] = [];
  for (const id of ids) {
    if (names.length >= room) break;
    const name = nameOf(id);
    if (name) names.push(name);
  }
  return { names, others: ids.length - names.length };
}

/** Seconds the Problem step needs: half the members, rounded up, at least one. */
export function secondsNeeded(members: number): number {
  return Math.max(Math.ceil(members * 0.5), 1);
}
