import { useAppSelector } from '../store/hooks';
import { usePast } from '../components/collaboration/flows/voting/QVFlow.plan';
import { countingUntil } from '../services/pathway/plan';

/**
 * For a list: how to speak of an issue's secret vote that has closed, as far as the lists' own reading of the
 * issue says (services/pathway/plan.ts `countDueBy`). `counting`: just closed, its ballots are being opened.
 * `closed`: the count is probably out, and the list cannot know, so its words are true either way. Null: any
 * other result, and one whose count a page has read on this device (services/countSeen.ts). No request, and
 * the same for every reader, whether or not they voted.
 */
export function useCountPending(issueId: string): 'counting' | 'closed' | null {
  const by = useAppSelector((s) => s.communities.initiativeCountBy[issueId]) || null;
  const over = usePast(by);
  const late = usePast(by && countingUntil(by));
  return by === null || over ? null : late ? 'closed' : 'counting';
}
