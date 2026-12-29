// What an open ballot's screen decides from what it read. Pure: no React, no reads.

/** Hearts from credits (h hearts cost h²). */
export const heartsFromCredits = (credits: number): number => Math.max(0, Math.round(Math.sqrt(credits)));

/** "Your vote" on an open vote: once it is on the issue, what the issue recorded, never what is set on this screen. */
export function heartsToShow(recorded: Readonly<Record<string, number>>, draft: Readonly<Record<string, number>>): Record<string, number> {
  const voted = Object.keys(recorded).length > 0;
  return Object.fromEntries(
    Object.entries(voted ? recorded : draft)
      .map(([id, n]): [string, number] => [id, voted ? heartsFromCredits(n) : n])
      .filter(([, hearts]) => hearts > 0),
  );
}

/** Hearts set on an open ballot that is not on the issue: they are lost if voting closes now. */
export const heartsUnsent = (draft: Readonly<Record<string, number>>, hasVoted: boolean): boolean =>
  !hasVoted && Object.values(draft).some((hearts) => hearts > 0);

/**
 * Whether the reader's ballot is among those of an open vote, from the ballots every reader's result page
 * fetches. Null when they were not read, or for a secret vote, whose ballots carry no names.
 */
export function votedAmong(allocations: Readonly<Record<string, unknown>> | null, reader: string | undefined, secret: boolean): boolean | null {
  if (secret || !allocations || !reader) return null;
  return Object.keys(allocations).some((id) => id.toLowerCase() === reader.toLowerCase());
}

/** The Result says "your hearts were not sent" when they were left on this page's ballot and no ballot of the reader is in the vote. */
export const unsentAtClose = (left: boolean, voted: boolean | null): boolean => left && voted === false;

/**
 * Keeps a slow read from undoing a newer one: `start()` as a read sets out, then `lands(turn)` as its
 * answer arrives, false when a read that set out later has landed already. A read still on its way
 * holds nobody up, so a busy vote keeps moving.
 */
export function newestRead(): { start: () => number; lands: (turn: number) => boolean } {
  let started = 0;
  let landed = 0;
  return {
    start: () => ++started,
    lands: (turn) => {
      if (turn < landed) return false;
      landed = turn;
      return true;
    },
  };
}
