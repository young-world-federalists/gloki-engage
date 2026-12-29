// Where a secret vote's count stands, as an issue's `get_config` says it (services/contracts/
// glokiEngageInitiative.ts), for its result. "Could not read" is kept apart from "nobody voted" all the
// way to the words: a result page once said nobody had voted because a node was restarting. Everything
// here comes from one read of the ballot, so its numbers always belong together. Pure (npm run test:pathway).

export interface SecretCount {
  /**
   * 'out': the count is over. 'counting': voting has closed, ballots are still being opened. 'failed': ballots
   * were cast and none was opened in time. 'unread': the ballot could not be read just now, which says nothing
   * about the vote. 'unusable': this app cannot use the ballot the issue points to.
   */
  count: 'out' | 'counting' | 'failed' | 'unread' | 'unusable';
  /** How many people were on its roll; null when not read, as for the counts below. */
  roll: number | null;
  /** Ballots on the ledger, ballots counted, and ballots opened that could not be read as one. */
  cast: number | null;
  counted: number | null;
  spoiled: number | null;
  /** Hearts per solution; empty until the count is out. */
  results: Record<string, number>;
  /**
   * This device made its reader's ballot and it is not among the ballots of the closed vote. Worked out from what
   * the device keeps and the list every reader fetches; no request depends on it, and nothing leaves the device.
   */
  missed: boolean;
}

const STATES: readonly string[] = ['out', 'counting', 'failed', 'unread', 'unusable'];

const number = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * The standing in a `get_config` answer, or null for an open vote. `linked`: the issue points to a secret
 * ballot; a configuration that did not arrive, or says nothing of the count, is then "could not read".
 */
export function secretCountOf(config: unknown, linked: boolean): SecretCount | null {
  const c = config && typeof config === 'object' ? (config as Record<string, unknown>) : {};
  const known = typeof c.count === 'string' && STATES.includes(c.count);
  if (!known && !linked) return null;
  const results = c.results && typeof c.results === 'object' ? (c.results as Record<string, unknown>) : {};
  return {
    count: known ? (c.count as SecretCount['count']) : 'unread',
    roll: number(c.roll),
    cast: number(c.cast),
    counted: number(c.counted),
    spoiled: number(c.spoiled),
    results: Object.fromEntries(Object.entries(results).filter(([, n]) => number(n) !== null)) as Record<string, number>,
    missed: c.missed === true,
  };
}

/** A later read that could not reach the ballot takes nothing away from what an earlier one found. */
export const keptCount = (was: SecretCount | null, now: SecretCount | null): SecretCount | null =>
  now?.count === 'unread' && was && was.count !== 'unread' ? was : now;

/** What a result page shows of a closed secret vote besides its result; null when there is a result to show. */
export function countState(count: SecretCount | null): 'counting' | 'uncounted' | 'unread' | 'unusable' | null {
  if (!count || count.count === 'out') return null;
  return count.count === 'failed' ? 'uncounted' : count.count;
}

/** How long after the close a reader may still be shown the ballots without the last ones, in seconds. */
const LAST_ARRIVAL_SECONDS = 60;

/**
 * The ballot this device made never reached the vote: the vote is over and its ballots are listed without it.
 * Not said of a ballot paper used on another device: that ballot counts, and SecretVoteNotice said so. Times in seconds.
 */
export const ballotMissed = (mine: { recorded: boolean; used: boolean } | null, closesAt: number, now: number): boolean =>
  !!mine && !mine.recorded && !mine.used && now >= closesAt + LAST_ARRIVAL_SECONDS;
