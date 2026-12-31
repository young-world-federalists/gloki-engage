// Where a person's card is: an entry in the languages of their profile
// (DigitalAgent.sol has no field for it, and existing profiles cannot gain one).
// Every entry that begins with "x-" belongs to the app: no screen shows one and
// a save keeps them. Pure, so it is tested without a node (rules.test.ts).

const MARK = 'x-gloki-card:1:';
const ID = /^0x[0-9a-f]{64}$/i;

export const cardMarker = (cardId: string): string => `${MARK}${cardId}`;

/** The card a profile's languages name, or null. */
export function cardIdFrom(languages: readonly unknown[]): string | null {
  for (const entry of languages) {
    if (typeof entry !== 'string' || !entry.startsWith(MARK)) continue;
    const id = entry.slice(MARK.length);
    if (ID.test(id)) return id;
  }
  return null;
}

/** The languages a screen may show. */
export const visibleLanguages = (languages: readonly unknown[]): string[] =>
  languages.filter((l): l is string => typeof l === 'string' && !l.startsWith('x-'));

/** The languages with this card's marker, replacing an older card's. */
export const withMarkers = (languages: readonly string[], cardId: string): string[] => [
  ...languages.filter((l) => !l.startsWith(MARK)),
  cardMarker(cardId),
];
