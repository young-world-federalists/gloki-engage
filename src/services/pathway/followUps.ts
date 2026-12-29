// "What happened next" on an issue that reached the Mandate: short dated notes
// its authors post after the vote ("3 Feb: sent to the WFM Council"), so the
// people who voted learn what became of the result (council e4, recommendation 5).
//
// One issue property per note, `followup_<ms>_<writer>`, written with the
// issue's own `set_property` (the contract lets only the issue's author and
// co-authors write, at any step). No contract change. A note is taken back by
// writing its property again as '' (the contract cannot delete a property; the
// node keeps the earlier value in its record).
//
// Pure: no network, no storage, nothing from the app's i18n, so Node's test
// runner reads it (npm run test:council).

const FOLLOW_UP_PREFIX = 'followup_';
/** The longest note, in characters: one or two sentences, like a text message. */
export const FOLLOW_UP_MAX = 280;

export interface FollowUp {
  /** Its property's key: the same note keeps it when it is taken back. */
  key: string;
  text: string;
  /** When it was posted (ISO). */
  at: string;
  /** Who posted it (agent id), as the writer's app said. Only an author can write, so it is one of them. */
  by: string;
}

type Properties = Readonly<Record<string, unknown>>;

const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** The note a property holds, or null (taken back, empty, or not one this app wrote). */
function noteOf(key: string, value: unknown): FollowUp | null {
  if (!key.startsWith(FOLLOW_UP_PREFIX) || typeof value !== 'string' || !value) return null;
  try {
    const v = JSON.parse(value) as Record<string, unknown>;
    if (!v || typeof v !== 'object' || v.v !== 1) return null;
    if (typeof v.text !== 'string' || !isTime(v.at) || typeof v.by !== 'string') return null;
    // Counted as the form counts, in whole characters: an emoji is one, and is never cut in half.
    const text = [...v.text.trim()].slice(0, FOLLOW_UP_MAX).join('');
    return text ? { key, text, at: v.at, by: v.by } : null;
  } catch {
    return null;
  }
}

/** The issue's notes, newest first. */
export function followUpsOf(properties: Properties | null | undefined): FollowUp[] {
  if (!properties) return [];
  const out: FollowUp[] = [];
  for (const [key, value] of Object.entries(properties)) {
    const note = noteOf(key, value);
    if (note) out.push(note);
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.key < b.key ? 1 : -1));
}

/** Why a note cannot be posted as typed. */
export type FollowUpRefusal = 'empty' | 'long';

/** The text as it will be posted: spaces at the ends removed, runs of blank lines made one. */
export const followUpText = (typed: string): string => typed.trim().replace(/\n{3,}/g, '\n\n');

/** The property to write for a new note, or why not. `by` is the writer's agent id. */
export function newFollowUp(
  typed: string,
  by: string,
  at: Date = new Date(),
): { ok: true; key: string; value: string } | { ok: false; why: FollowUpRefusal } {
  const text = followUpText(typed);
  if (!text) return { ok: false, why: 'empty' };
  if ([...text].length > FOLLOW_UP_MAX) return { ok: false, why: 'long' };
  const writer = by.replace(/^0x/i, '').slice(0, 8).toLowerCase().replace(/[^0-9a-z]/g, '');
  return {
    ok: true,
    key: `${FOLLOW_UP_PREFIX}${at.getTime()}_${writer || 'x'}`,
    value: JSON.stringify({ v: 1, text, at: at.toISOString(), by }),
  };
}

/** The value that takes a note back. */
export const TAKEN_BACK = '';
