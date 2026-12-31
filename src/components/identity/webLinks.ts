// The links of a public page. A card is read from its owner's node, so what it
// answers is checked again here: at most three, https only, and written the way
// the browser will open them (`href` turns look-alike and direction-changing
// characters into plain codes, so what is read is where the tap goes).
export function webLinks(links: readonly string[]): string[] {
  const shown: string[] = [];
  for (const link of links) {
    try {
      const url = new URL(link);
      if (url.protocol === 'https:') shown.push(url.href);
    } catch {
      // Not an address: not shown.
    }
  }
  return shown.slice(0, 3);
}
