// Who keeps the two ballot boxes, by name (docs/PILOT.md, "Build settings"). The
// names come from the build and stand nowhere in the code: whoever publishes a
// round's site sets them once both people have said yes.

/** Longest name shown, in characters. */
const NAME_LIMIT = 80;
/** Control characters, line breaks and the marks that turn the reading direction around. */
const NOT_PLAIN = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

/**
 * The two names in `VITE_PILOT_BOX_KEEPERS` (`A Person|B Person`), or null when
 * it is not set. Anything but two different names, each one line of plain text
 * of at most 80 characters, reads as not set.
 */
export function boxKeepers(setting: string | undefined = import.meta.env.VITE_PILOT_BOX_KEEPERS): [string, string] | null {
  const names = (setting ?? '').split('|').map((name) => name.trim());
  if (names.length !== 2 || names[0] === names[1]) return null;
  if (names.some((name) => !name || [...name].length > NAME_LIMIT || NOT_PLAIN.test(name))) return null;
  return [names[0], names[1]];
}
