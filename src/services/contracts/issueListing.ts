// Which of a community's listings of an issue counts. Pure: Node's test runner reads it.
//   node --test src/services/contracts/issueListing.council.test.ts

/** One issue as its community lists it: the node and agent that keep it, and its id. */
export interface IssueListing {
  address: string;
  agent: string;
  contract: string;
  /** When its community took the listing (seconds), as the community says. */
  at?: number;
}

/**
 * The first listing of each issue, in the community's order. The contract takes any id from any
 * member, also one it lists already: a later listing would send readers, and a members-only
 * community's reader pass, to another member's node. The starter's app lists an issue right after
 * it is made, so the first listing is the starter's.
 */
export function firstListings<T extends Pick<IssueListing, 'contract'>>(listings: readonly T[]): T[] {
  const seen = new Set<string>();
  return listings.filter(({ contract }) => {
    const id = contract.toLowerCase();
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

// ─── One issue, several communities ─────────────────────────────────────────
// The contract also takes an issue that another community lists. For someone in both it is one
// issue, of the community that listed it first, and it is read where that community says.

/** Whether `a` was listed before `b`; of two in the same second, the lower community id. */
const before = (a: { at: number; community: string }, b: { at: number; community: string }): boolean =>
  a.at !== b.at ? a.at < b.at : a.community < b.community;

/** Per issue: the community that listed it first, of those read so far. */
export type IssueHomes = Map<string, { at: number; community: string }>;

/** Takes note of a community's listing; whether it is the issue's first, as far as known. */
export function isFirstHome(homes: IssueHomes, community: string, { contract, at = 0 }: Pick<IssueListing, 'contract' | 'at'>): boolean {
  const id = contract.toLowerCase();
  const known = homes.get(id);
  const mine = { at, community };
  if (known && known.community !== community && before(known, mine)) return false;
  homes.set(id, mine);
  return true;
}

/** Each issue once, under the community that listed it first; the order is kept. */
export function oncePerIssue<T extends { id: string; communityId: string; listedAt?: number }>(items: readonly T[]): T[] {
  const homes: IssueHomes = new Map();
  for (const i of items) isFirstHome(homes, i.communityId, { contract: i.id, at: i.listedAt });
  return items.filter((i) => homes.get(i.id.toLowerCase())?.community === i.communityId);
}
