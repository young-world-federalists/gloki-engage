// Which of a community's listings of an issue counts. Pure: Node's test runner reads it.
//   node --test src/services/contracts/issueListing.council.test.ts

/** One issue as its community lists it: the node and agent that keep it, and its id. */
export interface IssueListing {
  address: string;
  agent: string;
  contract: string;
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
