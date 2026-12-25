// Letting several people into a members-only community at once (council plan,
// December 2026): what a list of ticks may hold, and what goes to the node.
// Pure, so it is tested on its own (waitingList.council.test.ts).

/** One approval lets in at most this many people, each ticked by hand. */
export const MAX_LET_IN = 20;

// Forty hex digits, not all zero: the zero address is no one's.
const AGENT = /^0x(?!0{40}$)[0-9a-fA-F]{40}$/;

/**
 * The agent ids to let in, without repeats. Throws on an empty list, on more
 * than MAX_LET_IN people and on anything that is not an agent id: nothing is
 * let in on a guess.
 */
export function cleanAgents(list: readonly string[]): string[] {
  const byId = new Map<string, string>();
  for (const agent of list) {
    if (!AGENT.test(agent)) throw new Error('This is not a person\'s agent id');
    if (!byId.has(agent.toLowerCase())) byId.set(agent.toLowerCase(), agent);
  }
  if (byId.size === 0) throw new Error('No one to let in');
  if (byId.size > MAX_LET_IN) throw new Error(`At most ${MAX_LET_IN} people at a time`);
  return [...byId.values()];
}

/** The ticks after a press on `id`: off if it was on, on if there is room for one more. */
export function toggleTick(ticked: ReadonlySet<string>, id: string, max: number): Set<string> {
  const next = new Set(ticked);
  if (next.has(id)) next.delete(id);
  else if (next.size < max) next.add(id);
  return next;
}

/** The community with the most people waiting; '' when nobody waits. A tie goes to the first in the list. */
export function mostWaiting(waiting: readonly { community: string }[]): string {
  const count = new Map<string, number>();
  for (const { community } of waiting) count.set(community, (count.get(community) ?? 0) + 1);
  let best = '';
  for (const [community, n] of count) if (n > (count.get(best) ?? 0)) best = community;
  return best;
}
