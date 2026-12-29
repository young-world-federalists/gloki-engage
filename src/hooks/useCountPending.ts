import { useAppSelector } from '../store/hooks';
import { usePast } from '../components/collaboration/flows/voting/QVFlow.plan';

/**
 * For a list: this issue's secret vote has closed and its ballots may still be being opened, as far as the
 * lists' own reading of the issue says (services/pathway/plan.ts `countDueBy`). No request, and the same
 * for every reader, whether or not they voted. False once a page of the issue has read the count.
 */
export function useCountPending(issueId: string): boolean {
  const by = useAppSelector((s) => s.communities.initiativeCountBy[issueId]) || null;
  const past = usePast(by);
  return by !== null && !past;
}
