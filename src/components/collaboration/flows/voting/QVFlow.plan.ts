// The vote plan as the vote's screens read it (PLAN.md W1-E, 5.5.3): QVFlow,
// VotePreview and VoteEngage. Hooks only; the rules are in services/pathway/.
//
// - The plan comes from the issue's shared snapshot (hooks/useIssueSnapshot.ts):
//   on the issue page that is the page's own read, so nothing is read twice.
// - An issue that reached Vote without a `vote_plan` (the TEST vote) has state
//   'none' and votes exactly as before: today's ballot, today's tally, no
//   closing time.
// - Nothing here reads or skips anything because of what a device did with a
//   ballot: the plan check reads the issue's solutions and backings once per
//   plan, the same for every reader.
import { useEffect, useMemo, useState } from 'react';
import { useAppSelector } from '../../../../store/hooks';
import { useIssueSnapshot } from '../../../../hooks/useIssueSnapshot';
import { useCommunityTrust } from '../../../../hooks/useCommunityTrust';
import { canParticipate } from '../../../../services/trustModel';
import { SECRET_BALLOT_PROPERTY } from '../../../../services/contracts/secretBallot';
import { readBallotSources } from '../../../../services/contracts/issuePlan';
import { checkPlan } from '../../../../services/pathway/ballotRule';
import { VOTE_PLAN_PROPERTY, closingTime, lastChange, plannedMode, votePlanFor } from '../../../../services/pathway/plan';
import type { VoteChange, VotePlanV1 } from '../../../../types/pathway';

export interface VotePlanView {
  /**
   * 'none': no plan (an issue that voted before plans, or a vote that is not an issue's);
   * 'loading': not known yet; 'plan': `plan` holds it; 'unreadable': there is a value this app
   * cannot read (no open ballot is offered then); 'error': the issue, or at the Vote its
   * properties, could not be read.
   */
  state: 'none' | 'loading' | 'plan' | 'unreadable' | 'error';
  plan: VotePlanV1 | null;
  /**
   * The issue says its vote is, or is about to be, secret: a ballot link, or a plan whose mode
   * reads "secret" (read leniently, as the adapter's guard does). While true, nothing names the
   * reader to the issue's node (`get_my_allocation` is not asked).
   */
  secretSaid: boolean;
  /** When the vote closes now (`closingTime`), or null. */
  closesAt: string | null;
  /** The last move of a fixed closing time, for "Closing time moved to {date} by {name}.". */
  lastChange: VoteChange | null;
  /** A stable text of the plan, to key work done once per plan. */
  key: string;
  /** Reads the issue again ("Try again"). */
  retry: () => void;
}

const hasLink = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';

/** The vote plan of an issue in Vote or Mandate. With no issue id, state 'none'. */
export function useVotePlan(issueId: string | undefined): VotePlanView {
  const snap = useIssueSnapshot(issueId ?? '');
  const { loadState, properties, propertiesKnown, liveStage, refresh } = snap;
  return useMemo((): VotePlanView => {
    const retry = () => void refresh();
    if (!issueId) return { state: 'none', plan: null, secretSaid: false, closesAt: null, lastChange: null, key: '', retry };
    if (loadState === 'loading') return { state: 'loading', plan: null, secretSaid: false, closesAt: null, lastChange: null, key: '', retry };
    if (loadState === 'error') return { state: 'error', plan: null, secretSaid: false, closesAt: null, lastChange: null, key: '', retry };
    // The issue was read but its properties were not: at the Vote that says nothing about a plan,
    // so never the old ballot. The screens say the read failed and offer "Try again".
    if (!propertiesKnown && (liveStage === 'vote' || liveStage === 'mandate')) {
      return { state: 'error', plan: null, secretSaid: false, closesAt: null, lastChange: null, key: '', retry };
    }
    const read = votePlanFor(properties, liveStage);
    const raw = properties[VOTE_PLAN_PROPERTY];
    const linked = hasLink(properties[SECRET_BALLOT_PROPERTY]);
    if (read.kind === 'plan') {
      const { plan } = read;
      return {
        state: 'plan',
        plan,
        secretSaid: linked || plan.mode === 'secret',
        closesAt: closingTime(plan),
        lastChange: lastChange(plan),
        key: JSON.stringify(plan),
        retry,
      };
    }
    if (read.kind === 'unreadable') {
      // A plan this app cannot read may still say "secret": err toward it.
      return { state: 'unreadable', plan: null, secretSaid: linked || plannedMode(raw) !== 'open', closesAt: null, lastChange: null, key: '', retry };
    }
    return { state: 'none', plan: null, secretSaid: linked, closesAt: null, lastChange: null, key: '', retry };
  }, [issueId, loadState, properties, propertiesKnown, liveStage, refresh]);
}

/**
 * The plan's ballot checked against the solutions and backings (`checkPlan`): the solutions
 * that met the plan's rule and are not on its ballot. Read once per plan (backings cannot change
 * once the vote has started). Empty while unknown, and for an issue without a plan.
 */
export function usePlanCheck(plan: VotePlanV1 | null, planKey: string, solutionsContractId: string | null | undefined, communityId: string | undefined): string[] {
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => (communityId ? s.communities.communityMembers[communityId] : undefined));
  const [found, setFound] = useState<{ key: string; missed: string[] } | null>(null);
  // Without the members, a rule that needs a backer cannot be judged: no line rather than a wrong one.
  const membersKey = Array.isArray(members) ? members.join(',') : '';
  const judgeable = !!plan && (!plan.rules.needsBacker || Array.isArray(members));
  const key = judgeable ? `${planKey}|${solutionsContractId ?? ''}|${membersKey}` : '';

  useEffect(() => {
    if (!key || !plan || !serverUrl || !publicKey || !solutionsContractId) return undefined;
    let cancelled = false;
    readBallotSources(serverUrl, publicKey, solutionsContractId).then(
      ({ solutions, backings }) => {
        if (!cancelled) setFound({ key, missed: checkPlan(plan, { solutions, backings, members: Array.isArray(members) ? members : [] }).missed });
      },
      (err: unknown) => console.error('Failed to check the vote plan:', err),
    );
    return () => {
      cancelled = true;
    };
    // Once per plan, place of the solutions and member list (the key holds all three).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, serverUrl, publicKey]);

  return found && found.key === key ? found.missed : [];
}

const MAX_DELAY_MS = 2 ** 31 - 1;

/** Whether `iso` has passed. Turns true by a timer at that moment, not only at the next read. */
export function usePast(iso: string | null): boolean {
  const at = iso ? Date.parse(iso) : Number.NaN;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!Number.isFinite(at) || now >= at) return undefined;
    const left = at - Date.now();
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(left + 50, MAX_DELAY_MS)));
    return () => clearTimeout(timer);
  }, [at, now]);
  return Number.isFinite(at) && now >= at;
}

/**
 * How many members may vote under the community's rule for the Vote stage, or null until every
 * member's trust is known (a count from half the answers would be wrong). A count only.
 */
export function useCanVoteCount(communityId: string | undefined): number | null {
  const members = useAppSelector((s) => (communityId ? s.communities.communityMembers[communityId] : undefined));
  const { ruleFor, trustOf, trustKnown, isReady } = useCommunityTrust(communityId);
  return useMemo(() => {
    if (!isReady || !Array.isArray(members) || !members.every(trustKnown)) return null;
    return members.filter((m) => canParticipate(ruleFor('vote'), trustOf(m), true)).length;
  }, [isReady, members, trustKnown, ruleFor, trustOf]);
}
