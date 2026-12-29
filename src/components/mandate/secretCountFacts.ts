// What a result page says about a secret vote's count: when a member is offered to open the ballots, and
// what this device's own count found. Pure (npm run test:council).
import type { Recount } from '../../services/ballot/tally.ts';
import type { SecretPoll } from '../../services/contracts/secretBallot.ts';

/** How long after the ballots can be opened a member is offered to do it: the boxes normally do it first. */
const COUNT_GRACE_SECONDS = 120;

type Counted = Pick<SecretPoll, 'cast' | 'counted' | 'spoiled' | 'opensAt' | 'openingEndsAt'>;

/** How many ballots are opened, and whether any member may open the others now (`now` in seconds). */
export function countOffer(poll: Counted, now: number): { done: number; canCount: boolean } {
  const done = poll.counted + poll.spoiled;
  return { done, canCount: done < poll.cast && now >= poll.opensAt + COUNT_GRACE_SECONDS && now < poll.openingEndsAt };
}

/**
 * Whether the hearts a page shows are the poll's totals, all of them: a check of other totals would say nothing
 * about the page. A choice that got hearts and is not on the page counts too: a page that leaves out the choice
 * with the most (the issue's authors can rewrite its `vote_plan`) names another winner.
 */
export function showsTotals(options: readonly { id: string; hearts: number }[], poll: Pick<SecretPoll, 'labels' | 'totals'>): boolean {
  const totals = new Map(poll.labels.map((id, i) => [id, poll.totals[i]]));
  const onPage = new Set(options.map(({ id }) => id));
  return options.every(({ id, hearts }) => (totals.get(id) ?? 0) === hearts)
    && poll.labels.every((id, i) => onPage.has(id) || !(poll.totals[i] > 0));
}

/**
 * What to say of a recount: `agrees`; `byHand`: it agrees as far as this device can see, but ballots were
 * opened by their voters and cannot be read here; `left`: the totals are right for what was counted, and
 * ballots that open here were not counted in time; `differs`: the totals are not what the ballots say.
 */
export function verdictOf(found: Recount): 'agrees' | 'byHand' | 'left' | 'differs' {
  if (found.agrees) return found.byHand ? 'byHand' : 'agrees';
  return found.left ? 'left' : 'differs';
}
