// "Who voted: 16." read as a label and its value (26 Dec 2026). The label is the words
// before the first colon, when they are few: a screen then sets them in bold ink and
// the rest in its usual note, so that a list of facts can be scanned. French puts a
// space before its colon ("Qui a voté : 16."); that space stays with the label.
// Pure: Node's test runner reads it.

/** Longest label read as one, in characters. A longer start is a sentence, not a label. */
const MAX_LEAD = 32;

/** `[label with its colon, the rest]`, or `null` when the text has no short label. */
export function splitLead(text: string): [string, string] | null {
  const at = text.indexOf(':');
  if (at <= 0 || at > MAX_LEAD) return null;
  // "12:30" is a time, not a label.
  if (/\d/.test(text[at - 1] ?? '') && /\d/.test(text[at + 1] ?? '')) return null;
  const rest = text.slice(at + 1);
  if (rest.trim() === '') return null;
  return [text.slice(0, at + 1), rest];
}
