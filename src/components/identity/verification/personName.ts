// A person's name on the verification pages. The registry answers an empty
// name when a person has no profile to read a name from (personSummary; it
// used to answer the first eight characters of the id). A piece of an id is
// not a name: these pages say so in words and show the id as an id.

/** The person's name, or null when all that is known of them is their id. */
export function nameOrNull(summary: { name: string } | undefined, key: string): string | null {
  const name = summary?.name?.trim();
  if (!name || name === key.slice(0, 8)) return null;
  return name;
}

/** First six and last six characters of an agent id, enough to compare by eye. */
export function shortId(key: string): string {
  return key.length > 14 ? `${key.slice(0, 6)}…${key.slice(-6)}` : key;
}
