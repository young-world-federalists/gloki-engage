// What people type about themselves or to each other is shown as they wrote it, but for the
// characters that turn text around: they can make a name or an address read as something else.

/** Embeddings, overrides and isolates (U+202A to U+202E, U+2066 to U+2069). Arabic and Hebrew need none of them. */
const TURNS = /[\u202A-\u202E\u2066-\u2069]/g;
/** White space, and what shows as nothing: joiners, marks, fillers, controls, the empty braille cell. */
const NOTHING = /[\s\p{Cc}\p{Cf}\p{Z}\p{Default_Ignorable_Code_Point}\u2800]/gu;

export const withoutTurns = (text: string): string => text.replace(TURNS, '');

/** Longer than any name people go by: one of hundreds of letters would push the buttons off a screen. */
const MOST_LETTERS = 60;

/** A name as it may stand among the app's own words: one line, turning no text around, that shows something and ends. */
export function plainName(name: string): string {
  const plain = withoutTurns(name).replace(/[\s\p{Cc}]+/gu, ' ').trim();
  if (isBlank(plain)) return '';
  const letters = [...plain];
  return letters.length > MOST_LETTERS ? `${letters.slice(0, MOST_LETTERS).join('').trim()}…` : plain;
}

/** Whether nothing of this text would show. */
export const isBlank = (text: string): boolean => text.replace(NOTHING, '') === '';
