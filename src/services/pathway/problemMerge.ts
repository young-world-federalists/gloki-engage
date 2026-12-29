// Two authors editing one issue's text (29 Dec 2026). A save writes every field
// of the text, so what someone else saved since this edit was started must go
// back with it. Field by field: what the person changed is theirs, what they did
// not touch is the issue's as it is now, and a field both changed is a clash the
// person settles. Pure: no React, no reads.
import { sameProblem, type ProblemFormValue } from './problemForm.ts';

export type ProblemField = 'title' | 'text' | 'sources' | 'countries';
const FIELDS: readonly ProblemField[] = ['title', 'text', 'sources', 'countries'];

/** `form` with `fields` as `from` has them. */
export function takeFields(form: ProblemFormValue, from: ProblemFormValue, fields: readonly ProblemField[]): ProblemFormValue {
  return fields.reduce<ProblemFormValue>((out, field) => ({ ...out, [field]: from[field] }), form);
}

/**
 * `mine`, started from `base`, on the text as it is `now`. A clash keeps the
 * person's words in `form` and names the field.
 */
export function mergeProblem(
  base: ProblemFormValue,
  mine: ProblemFormValue,
  now: ProblemFormValue,
): { form: ProblemFormValue; clashes: ProblemField[] } {
  // Compared as they would be stored (spaces, the order of countries), one field at a time.
  const same = (field: ProblemField, a: ProblemFormValue, b: ProblemFormValue) => sameProblem(a, takeFields(a, b, [field]));
  const untouched = FIELDS.filter((field) => same(field, base, mine));
  const clashes = FIELDS.filter(
    (field) => !untouched.includes(field) && !same(field, base, now) && !same(field, mine, now),
  );
  return { form: takeFields(mine, now, untouched), clashes };
}
