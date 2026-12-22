import { useEffect, useMemo, useState } from 'react';
import { useFlowContract } from '../components/collaboration/flows/shared/useFlowContract';
import * as qvApi from '../components/collaboration/flows/voting/qvApi';
import * as approvalApi from '../components/collaboration/flows/voting/approvalApi';
import type { ImpactAssessment } from '../components/collaboration/flows/voting/approvalApi';
import { resolveInitiativeStageContract } from '../services/contracts/initiative';
import { getComments, getCommentVotes } from '../components/collaboration/flows/discussion/discussionApi';
import { rankCauses, type CauseRank } from '../utils/causes';
import { getRatification } from '../services/mandateRatification';
import { getInitiative } from '../services/contracts/initiative';
import { isDemoDataMode } from '../services/dataMode';
import { contractRead } from '../services/api';
import type { IMethod } from '../services/interfaces';
import { fetchCommunityMembers, fetchCommunityActiveMembers } from '../store/slices/communitiesSlice';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import { reportError } from '../services/errorText';
import {
  MANDATES_BY_KEY,
  DEFAULT_MANDATE_KEY,
  isMandateRatified,
  type PublishedMandate,
  type MandateArticle,
  type MandateIndicator,
  type MandateRatification,
} from '../services/demo/fixtures/mandate';

interface ApprovalProposal {
  id: string;
  text: string;
  commitments?: string[];
  expertReviews?: { expert: string; metrics: string[]; note?: string; timestamp: number }[];
  causeId?: string;
}

/** Where the mandate on screen comes from: 'sample' is the demo fixture, the
 *  rest are the real layer (and a demo issue that has a result of its own). */
export type MandateState = 'sample' | 'loading' | 'noResult' | 'ready' | 'error';

export interface UseMandateResult {
  mandate: PublishedMandate;
  state: MandateState;
  /** The two solutions with the most hearts have the same number: there is no winner. */
  voteTied: boolean;
  /** The solutions that share first place, when `voteTied`. */
  tiedWith: string[];
  /** What the failed read threw, when `state` is 'error' (for `errorText`, never for the screen). */
  error: unknown;
}

/** A mandate with nothing in it: what a real page starts from. Every field a
 *  real page shows is then filled from the network, or the row stays out. A real
 *  page never borrows from the sample fixture (docs/DEMO_MODE.md). */
function emptyMandate(id: string | undefined): PublishedMandate {
  return {
    id: id ?? '',
    title: '',
    problem: '',
    status: 'published',
    ratifiedOn: '',
    countries: [],
    preamble: '',
    articles: [],
    indicators: [],
    provenance: {
      participants: 0,
      countries: 0,
      deliberationMonths: 0,
      voteWinner: '',
      convictionBackers: 0,
      eligible: 0,
      voters: 0,
    },
    adopters: [],
    specVersion: '1.0',
  };
}

/**
 * FOR OURI — the S6 "consume". Derives the published mandate's articles
 * (commitments) and indicators (expert metrics) from the winning solution, read
 * back through the SAME approval/qv contracts the vote card uses. Resolves the
 * initiative's vote + proposals contracts (the QVFlow pattern), picks the winner
 * by qv results, joins to its approval twin, and maps its spine onto the mandate
 * shape. Falls back to the hand-authored fixture when no spine exists. No new
 * contract methods — reads get_results + get_proposals only.
 */
export function useMandate(
  initiativeId: string | undefined,
  communityId?: string,
  refreshToken: number = 0,
): UseMandateResult {
  // The page's data layer, read while rendering (the page wrapper sets it before
  // any child renders). Only a demo page starts from the sample mandate; there
  // `initiativeId` is a contract id, not a fixture key, so the lookup resolves
  // to the default sample. A real page starts from an empty mandate.
  const demo = isDemoDataMode();
  const fixture = useMemo<PublishedMandate>(
    () => (demo ? (MANDATES_BY_KEY[initiativeId ?? ''] ?? MANDATES_BY_KEY[DEFAULT_MANDATE_KEY]) : emptyMandate(initiativeId)),
    [demo, initiativeId],
  );

  const parent = initiativeId ?? '';
  const { contractId: voteContractId, isReady: voteReady } = useFlowContract(
    parent, 'quadratic_vote', 'qv_contract.py', '', parent, 'voteContractId',
  );
  const { contractId: proposalsContractId, isReady: proposalsReady } = useFlowContract(
    `${parent}_proposals`, 'approval_voting', 'approval_contract.py', '', parent, 'proposalsContractId',
  );

  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const communityMembers = useAppSelector((s) => s.communities.communityMembers);
  const communityActiveMembers = useAppSelector((s) => s.communities.communityActiveMembers);

  const [results, setResults] = useState<Record<string, number> | null>(null);
  const [proposals, setProposals] = useState<Record<string, ApprovalProposal> | null>(null);
  const [voters, setVoters] = useState<number | null>(null);
  const [ratification, setRatification] = useState<MandateRatification | null>(null);
  // Causes ranked in the discussion contract (S35 F2, Task 11) — resolved
  // read-only alongside the vote/proposals contracts below, so the winning
  // solution's cause alignment can be shown on the mandate card.
  const [causes, setCauses] = useState<CauseRank[]>([]);
  // Task 14 — impact assessments, read back from the same approval contract
  // the winner's commitments/metrics come from; isolated so a failed read
  // never blanks the mandate card.
  const [assessments, setAssessments] = useState<ImpactAssessment[]>([]);
  // Real layer only: the issue's own title, problem text and countries, and
  // whether the read of its result failed.
  const [details, setDetails] = useState<{ title?: string; description?: string; countries?: string[] } | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [readError, setReadError] = useState<unknown>(null);
  // Real layer only: the stage the issue is in ('mandate' once its vote has closed).
  // null: not read yet, or the issue could not say.
  const [stage, setStage] = useState<string | null>(null);

  // Clear derived state the instant the initiative changes so the memo falls back
  // to the new id's fixture rather than flashing the previous mandate's spine
  // until the fresh read-back lands.
  const [stateFor, setStateFor] = useState(initiativeId);
  if (initiativeId !== stateFor) {
    setStateFor(initiativeId);
    setResults(null);
    setProposals(null);
    setVoters(null);
    setRatification(null);
    setCauses([]);
    setAssessments([]);
    setDetails(null);
    setStage(null);
    setReadFailed(false);
  }

  // Eligible denominator N — mirror MandateActivityCard: fetch the community's
  // member + active-member counts so turnout reads "X of N".
  useEffect(() => {
    if (!serverUrl || !publicKey || !communityId) return;
    if (!communityMembers[communityId]) {
      dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
    }
    if (communityActiveMembers[communityId] === undefined) {
      dispatch(fetchCommunityActiveMembers({ serverUrl, publicKey, contractId: communityId }));
    }
  }, [serverUrl, publicKey, communityId, communityMembers, communityActiveMembers, dispatch]);

  useEffect(() => {
    let cancelled = false;
    if (!initiativeId || !serverUrl || !publicKey) return;
    if (!voteReady || !voteContractId || !proposalsReady || !proposalsContractId) return;
    (async () => {
      try {
        const [r, p, allocs, ratif, ia, det, stg] = await Promise.all([
          qvApi.getResults(serverUrl, publicKey, voteContractId),
          approvalApi.getProposals(serverUrl, publicKey, proposalsContractId),
          qvApi.getAllocations(serverUrl, publicKey, voteContractId),
          getRatification(serverUrl, publicKey, initiativeId),
          approvalApi.getImpactAssessments(serverUrl, publicKey, proposalsContractId).catch(() => []),
          // A real page takes its title and problem text from the issue itself.
          demo ? Promise.resolve(null) : getInitiative(serverUrl, publicKey, initiativeId).catch(() => null),
          // And its stage: a vote that is still open has hearts but no mandate yet.
          demo
            ? Promise.resolve(null)
            : contractRead({ serverUrl, publicKey, contractId: initiativeId, method: { name: 'get_stage', values: {} } as IMethod }).catch(() => null),
        ]);
        if (cancelled) return;
        setReadFailed(false);
        setDetails(det && typeof det === 'object' ? (det as { title?: string; description?: string; countries?: string[] }) : null);
        setStage(typeof stg === 'string' ? stg : null);
        setResults((r as Record<string, number>) || {});
        setProposals((p as Record<string, ApprovalProposal>) || {});
        setVoters(Object.keys((allocs as Record<string, unknown>) || {}).length);
        setRatification(ratif);
        setAssessments((ia as ImpactAssessment[]) || []);
      } catch (err) {
        reportError('useMandate', err);
        if (!cancelled) { setResults({}); setProposals({}); setVoters(0); setRatification(null); setAssessments([]); setReadFailed(true); setReadError(err); }
      }
      // Causes (S35 F2, Task 11) — read-only resolve of the discussion
      // sub-contract, same pattern as TopCausesPanel/DiscussionPill: never
      // useFlowContract, which can deploy + register from a display path.
      try {
        const discRef = await resolveInitiativeStageContract(serverUrl, publicKey, initiativeId, 'discussionContractId');
        if (cancelled) return;
        if (discRef?.contractId) {
          const [comments, votes] = await Promise.all([
            getComments(serverUrl, publicKey, discRef.contractId),
            getCommentVotes(serverUrl, publicKey, discRef.contractId),
          ]);
          if (!cancelled) setCauses(rankCauses(comments, votes));
        } else if (!cancelled) {
          setCauses([]);
        }
      } catch {
        if (!cancelled) setCauses([]);
      }
    })();
    return () => { cancelled = true; };
  }, [initiativeId, serverUrl, publicKey, voteReady, voteContractId, proposalsReady, proposalsContractId, refreshToken, demo]);

  const eligible = communityId
    ? (communityActiveMembers[communityId]
        ?? (Array.isArray(communityMembers[communityId]) ? communityMembers[communityId].length : 0))
    : 0;

  // The solutions in order of hearts. Two at the top with the same number is a
  // tie: no winner is named (the sort alone would pick one without saying so).
  const ranked = useMemo(() => (results ? Object.entries(results).sort((a, b) => b[1] - a[1]) : []), [results]);
  const voteTied = ranked.length > 1 && ranked[0][1] > 0 && ranked[0][1] === ranked[1][1];
  const tiedWith = useMemo(
    () => (voteTied ? ranked.filter(([, n]) => n === ranked[0][1]).map(([id]) => proposals?.[id]?.text ?? '').filter(Boolean) : []),
    [voteTied, ranked, proposals],
  );

  const mandate = useMemo<PublishedMandate>(() => {
    // The issue's own words on a real page; the sample's on a demo page.
    const own: PublishedMandate = demo
      ? fixture
      : {
          ...fixture,
          title: details?.title ?? '',
          problem: details?.description ?? '',
          countries: Array.isArray(details?.countries) ? details.countries : [],
        };
    if (!results || !proposals) return own;
    const winnerId = voteTied || !((ranked[0]?.[1] ?? 0) > 0) ? undefined : ranked[0]?.[0];
    const winner = winnerId ? proposals[winnerId] : undefined;
    const commitments = winner?.commitments ?? [];
    // Demo: a sample issue with no result of its own shows the sample mandate whole.
    if (demo && commitments.length === 0) return fixture;
    const articles: MandateArticle[] = commitments.map((body, i) => ({ id: `art-${i + 1}`, title: '', body }));
    // De-dupe labels: two reviews on the winner could name the same metric,
    // which would collide on React keys and map many→one in the ratification merge.
    const metrics = [...new Set((winner?.expertReviews ?? []).flatMap((rv) => rv.metrics))];
    // Merge host/expert-entered target/baseline/cadence onto each derived
    // indicator by label; unfilled indicators keep empty strings (pending).
    const indicators: MandateIndicator[] = metrics.length
      ? metrics.map((label) => {
          const r = ratification?.indicators[label];
          return { label, target: r?.target ?? '', baseline: r?.baseline ?? '', cadence: r?.cadence ?? '' };
        })
      : fixture.indicators;
    // Turnout: live counts. Before they land a demo page shows the sample's
    // numbers, a real page shows none (its base holds zeros).
    const liveEligible = eligible > 0 ? eligible : fixture.provenance.eligible;
    const liveVoters = voters ?? fixture.provenance.voters;
    // Cause alignment (S35 F2, Task 11) — the winning solution's causeId,
    // resolved to text/rank against the discussion contract's current ranks
    // (the same "found or unranked" lookup CauseLine's other three callers do).
    const foundCause = winner?.causeId ? causes.find((c) => c.comment.id === winner.causeId) : undefined;
    // Task 14 — the winning solution's impact assessments (possibly empty).
    const winnerAssessments = winnerId ? assessments.filter((a) => a.proposalId === winnerId) : [];
    return {
      ...own,
      status: isMandateRatified(indicators) ? 'ratified' : 'published',
      articles,
      indicators,
      provenance: {
        ...own.provenance,
        voteWinner: winner?.text || own.provenance.voteWinner,
        eligible: liveEligible,
        voters: liveVoters,
      },
      causeId: winner?.causeId,
      causeText: foundCause?.comment.text,
      causeRank: foundCause?.rank,
      causeResolvable: causes.length > 0,
      assessments: winnerAssessments,
    };
  }, [results, proposals, ratification, voters, eligible, fixture, causes, assessments, demo, details, ranked, voteTied]);

  // What the page should say. A demo page always has something to show; a real
  // page has a mandate only once its vote has a result.
  let state: MandateState;
  if (demo) state = mandate === fixture ? 'sample' : 'ready';
  else if (readFailed) state = 'error';
  else if (!results || !proposals) state = 'loading';
  // The vote is still open (or has not started): leading is not winning. The page
  // keeps its "no mandate yet" words until the issue itself is in the mandate stage.
  else if (stage !== null && stage !== 'mandate') state = 'noResult';
  else if (voteTied || (ranked[0]?.[1] ?? 0) > 0) state = 'ready';
  else state = 'noResult';

  return { mandate, state, voteTied, tiedWith, error: readFailed ? readError : null };
}
