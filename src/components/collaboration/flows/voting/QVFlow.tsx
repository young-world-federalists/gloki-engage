import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Heart, Plus, Minus, ChevronDown } from 'lucide-react';
import type { FlowProps } from '../types';
import { useFlowContract } from '../shared/useFlowContract';
import { useContractSync } from '../shared/useContractSync';
import { isDemoDataMode } from '../../../../services/dataMode';
import { getHintSeen, markHintSeen } from '../../../onboarding/welcomeHints';
import * as api from './qvApi';
import * as approvalApi from './approvalApi';
import { useAppSelector } from '../../../../store/hooks';
import { useI18n, useT } from '../../../../i18n';
import { Banner, Button, FactList, PeopleCount, ProgressBar, UserIdentity, WaitSteps } from '../../../shared';
import { useToast } from '../../../shared/useToast';
import { displayNameFor } from '../../../../utils/displayName';
import { REGIONS, regionOf, regionColorVar, type RegionId } from '../../../../utils/regions';
import { resolveInitiativeStageContract } from '../../../../services/contracts/initiative';
import { getComments, getCommentVotes } from '../discussion/discussionApi';
import { rankCauses, type CauseRank } from '../../../../utils/causes';
import type { ImpactAssessment } from './approvalApi';
import CauseLine from '../../../initiative/CauseLine';
import ImpactAssessmentCard from '../../../initiative/ImpactAssessmentCard';
import styles from './QVFlow.module.scss';
import { useLoadWhenReady } from '../../../../hooks/useLoadWhenReady';
import { canCastSecretVote, sendWaitsFor, setUpStanding, useRecount, useSecretVote, type AwaitedVote } from '../../../../hooks/useSecretVote';
import { ballotIsIn, castSecretVote, myChoices, type VoteStep } from '../../../../services/contracts/secretBallot';
import { noteOfError, noteOfOutcome, noteStands, type CastNote } from './castNote';
import SecretVoteNotice from './SecretVoteNotice';
import SecretVoteOrganizer from './SecretVoteOrganizer';
import { errorCode, errorText, reportError } from '../../../../services/errorText';
import { secretDisclosureLines } from '../../../../utils/secretDisclosure';
import { SECRET_BALLOT_REQUIRED } from '../../../../services/contracts/glokiEngageInitiative';
import { useIssueMoverDetail } from '../../../../hooks/useIssueMovers';
import { usePersonNames } from '../../../../hooks/usePersonNames';
import { useVoters } from '../../../../hooks/useVoters';
import { pageStatus } from '../../../../services/liveSync';
import { ballotsOf, tallyOnBallot, votersAmong } from '../../../../services/pathway/ballotRule';
import { BOX, VOTERS, msgText, pathwayFormat } from '../../../../services/pathway/progressMessages';
import { plainSigns, solutionCount } from '../../../../services/pathway/solutionFields';
import type { Msg } from '../../../../types/pathway';
import VoteBar from '../../../initiative/VoteBar';
import { usePast, usePlanCheck, useVotePlan } from './QVFlow.plan';
import type { BoxFacts } from '../../../initiative/nowNext';
import { inTap } from '../../../../services/ibc';
import { heartsToShow, heartsUnsent, newestRead } from './openBallot';
import CommunityText from '../../../shared/CommunityText';

interface QvProposal { id: string; text: string; author: string; timestamp: string | number }
interface ExpertReview { expert: string; metrics: string[]; note?: string; timestamp: number }
interface ApprovalProposal {
  id: string; text: string; author: string; timestamp: number | string;
  commitments?: string[]; metrics?: string[]; expertReviews?: ExpertReview[]; causeId?: string;
}
interface Config { credits_per_voter: number; status: string }

// A ballot row: hearts/results from qv, commitments/metrics/reviewed from approval,
// causeId/causeText/causeRank from the discussion contract (S35 F2, Task 11),
// assessments from the same approval contract (Task 14).
interface BallotSolution {
  id: string; text: string; author: string;
  commitments: string[]; metrics: string[]; reviewed: boolean;
  now?: string;
  causeId?: string; causeText?: string; causeRank?: number | null;
  assessments: ImpactAssessment[];
  /** A secret poll's choice whose solution this app cannot find: shown all the same, so every choice can be reached. */
  missing?: boolean;
}

interface QVFlowProps extends FlowProps {
  /** Active community member count — denominator for the 75% turnout footer. */
  communityMemberCount?: number;
  /** Hosting community: lets an issue's authors set up a secret vote for its members. */
  communityId?: string;
  /**
   * Told a secret vote's numbers each time this screen reads them (the issue page's box says
   * them): null while the vote is not secret or not read. Nothing is read for it.
   */
  onSecretFacts?: (facts: BoxFacts | null) => void;
  /** Demo pages only: after this reader's open ballot went in (demo issues send no events). */
  onDemoWrote?: () => void;
  /** Told whether hearts stand on this open ballot unsent: the page turns to the Result at the close, and says so there. */
  onUnsentHearts?: (unsent: boolean) => void;
}

// Hearts are whole votes; their cost is quadratic (h hearts cost h² from a shared
// pool). We store hearts in the draft and convert to credits (h²) on submit, so the
// contract's sqrt-based results read back as whole votes (sqrt(h²) = h).
const heartCost = (hearts: number): number => hearts * hearts;

// A heart button names its solution by its first six words, for a screen reader.
const firstWords = (text: string): string => text.trim().split(/\s+/).slice(0, 6).join(' ');

const QVFlow: React.FC<QVFlowProps> = ({ instanceId, parentContractId, stageKey, communityMemberCount = 0, communityId, onSecretFacts, onDemoWrote, onUnsentHearts }) => {
  const t = useT();
  const { locale, tn } = useI18n();
  // Real pages say "review", never "expert": it is a title anyone can give themselves. Demo keeps its words.
  const real = !isDemoDataMode();
  // Who can end an open vote, for the line under the ballot: "you" to the movers themselves.
  const movers = useIssueMoverDetail(parentContractId ?? '');
  // How the vote was set up when it started (`vote_plan`, PLAN.md 5.5.3). An issue that reached
  // Vote without one (the TEST vote) votes exactly as before: `planned` stays false.
  const votePlan = useVotePlan(parentContractId);
  // An issue can vote by secret ballot instead (services/secretVote.ts). The
  // readers below then answer from that ballot, and this screen swaps its
  // cast step, its privacy line and its results for the secret vote's.
  const awaited: AwaitedVote = { awaited: votePlan.linked ? 'linked' : votePlan.secretSaid ? 'planned' : null, closesAt: votePlan.closesAt };
  const secret = useSecretVote(parentContractId, communityId, awaited);
  const sv = secret.status === 'on' ? secret.view : null;
  const plan = votePlan.plan;
  const planned = votePlan.state === 'plan' && !!plan;
  // Who can vote (hooks/useVoters.ts). In an open members vote only the ballots of the people on its
  // list count: every figure below is taken from `counted`. Members' trust is asked for an open vote
  // of verified members alone: a secret one counts the people on its list, and asks nothing more.
  const voters = useVoters(parentContractId, communityId, { want: sv || votePlan.secretSaid || secret.status !== 'off' ? 'rule' : 'people' });
  const ofMembers = !sv && plan?.v === 2;
  // While the issue says its vote is, or is about to be, secret, nothing names this reader to the
  // issue's node: the open ballot's `get_my_allocation` is not asked (5.5.3, R-B ruling 4). This
  // follows what the issue says, never what this device did with a ballot.
  const askMine = !votePlan.secretSaid && votePlan.state !== 'loading' && votePlan.state !== 'error'
    && secret.status !== 'on' && secret.status !== 'unusable' && secret.status !== 'error';
  const [castStep, setCastStep] = useState<VoteStep | null>(null);
  // Why the last try to make or send a secret ballot came to nothing.
  const [castFailed, setCastFailed] = useState<CastNote | false>(false);
  const [openCastError, setOpenCastError] = useState<string | null>(null);
  // Voting closed while the node's page was open: whether the ballot went in is not known.
  const [closedApproving, setClosedApproving] = useState(false);
  // The open ballot was refused because the vote had just been made secret: nothing was sent.
  const [madeSecret, setMadeSecret] = useState(false);
  const { contractId, isReady, isDeploying, hasError, errorMessage, statusMessage, retry } =
    useFlowContract(instanceId, 'quadratic_vote', 'qv_contract.py', '', parentContractId, stageKey);
  // The initiative's approval (proposals) contract is the canonical home of the S4
  // commitments + expert-metrics spine. The vote card READS it (never writes) and
  // joins by proposal id. FOR OURI: this is the carry — S6 reads the winning
  // solution's commitments/metrics from the same approval contract.
  const { contractId: proposalsContractId, isReady: proposalsReady } =
    useFlowContract(`${parentContractId}_proposals`, 'approval_voting', 'approval_contract.py', '', parentContractId, 'proposalsContractId');

  const toast = useToast();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const communityName = useAppSelector((s) => (communityId ? String(s.communities.communityProperties[communityId]?.name ?? '') : ''));

  const [qvProposals, setQvProposals] = useState<Record<string, QvProposal>>({});
  const [approvalProposals, setApprovalProposals] = useState<Record<string, ApprovalProposal>>({});
  // Task 14 — impact assessments, read from the same approval contract as
  // commitments/expert reviews; isolated so a failed read never blanks the ballot.
  const [impactAssessments, setImpactAssessments] = useState<ImpactAssessment[]>([]);
  // Causes ranked in the discussion contract (S35 F2, Task 11) — resolved
  // read-only, once, so each ballot row can show which cause it addresses.
  const [causes, setCauses] = useState<CauseRank[]>([]);
  const [config, setConfig] = useState<Config>({ credits_per_voter: 100, status: 'open' });
  const [allAllocations, setAllAllocations] = useState<Record<string, Record<string, number>>>({});
  const [openResults, setResults] = useState<Record<string, number>>({});
  const [myAllocation, setMyAllocation] = useState<Record<string, number>>({});
  const [draft, setDraft] = useState<Record<string, number>>({});
  const draftInitialized = useRef(false);
  const [loading, setLoading] = useState(false);
  // "Loading…" replaces the ballot only until the first read lands, never on a later read:
  // another member's vote must not take the ballot away from under someone placing hearts.
  const [loadedOnce, setLoadedOnce] = useState(false);
  // The first read failed: said as that, never shown as a ballot with nothing on it.
  const [unread, setUnread] = useState(false);
  const [reads] = useState(newestRead);
  const [submitting, setSubmitting] = useState(false);
  // S19 M2: the how-hearts-work prose folds behind an inline expand — open on a
  // user's very first ballot (north star 1), collapsed on every later one.
  const [guideOpen, setGuideOpen] = useState(() => !getHintSeen('qvGuide'));
  // One live line for the whole ballot (screen readers), and the row whose next heart cannot be paid for.
  const [announce, setAnnounce] = useState('');
  const [capRow, setCapRow] = useState<string | null>(null);
  // After casting in this visit, focus lands on the confirmation (not on first load).
  const votedRef = useRef<HTMLDivElement>(null);
  const castHere = useRef(false);

  // "Voted" = this member already has an allocation (hard-lock once cast). FOR OURI:
  // derived client-side from get_my_allocation; no new contract method needed.
  const hasVoted = sv ? !!sv.mine : Object.keys(myAllocation).length > 0;

  // Nothing is said when this screen goes: what it last said is what the close left behind.
  const unsent = !sv && heartsUnsent(draft, hasVoted);
  useEffect(() => {
    onUnsentHearts?.(unsent);
  }, [onUnsentHearts, unsent]);

  // A demo issue sends no events: once this reader's open ballot went in here, the demo page's box
  // reads its counts again. Never on the real layer. (Runs before the effect below clears castHere.)
  useEffect(() => {
    if (hasVoted && castHere.current && !sv && isDemoDataMode()) onDemoWrote?.();
  }, [hasVoted, sv, onDemoWrote]);

  useEffect(() => {
    if (!hasVoted || !castHere.current) return;
    castHere.current = false;
    votedRef.current?.focus();
    votedRef.current?.scrollIntoView({ block: 'nearest' });
  }, [hasVoted]);

  // The one-time hint burns only once a ballot actually renders — a mount that
  // dies in the deploy/error path must not cost the user their one expanded read.
  useEffect(() => {
    if (isReady && !hasError && !hasVoted) markHintSeen('qvGuide');
  }, [isReady, hasError, hasVoted]);

  const fetchData = useCallback(async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    setLoading(true);
    const turn = reads.start();
    try {
      const [p, c, ma, aa, r, ap, ia] = await Promise.all([
        api.getProposals(serverUrl, publicKey, contractId),
        api.getConfig(serverUrl, publicKey, contractId),
        askMine ? api.getMyAllocation(serverUrl, publicKey, contractId) : Promise.resolve(null),
        api.getAllocations(serverUrl, publicKey, contractId), // always — for turnout count
        api.getResults(serverUrl, publicKey, contractId),
        proposalsReady && proposalsContractId
          ? approvalApi.getProposals(serverUrl, publicKey, proposalsContractId)
          : Promise.resolve(null),
        proposalsReady && proposalsContractId
          ? approvalApi.getImpactAssessments(serverUrl, publicKey, proposalsContractId).catch(() => [])
          : Promise.resolve([]),
      ]);
      if (!reads.lands(turn)) return;
      setQvProposals((p as Record<string, QvProposal>) || {});
      setConfig((c as Config) || { credits_per_voter: 100, status: 'open' });
      const mine = (ma as Record<string, number>) || {};
      // Not asked during a secret vote: what this device sent then comes from its own receipts (`sv.mine`).
      if (askMine) setMyAllocation(mine);
      if (askMine && !draftInitialized.current) {
        setDraft(heartsToShow(mine, {}));
        draftInitialized.current = true;
      }
      setAllAllocations((aa as Record<string, Record<string, number>>) || {});
      setResults((r as Record<string, number>) || {});
      if (ap) setApprovalProposals(ap as Record<string, ApprovalProposal>);
      setImpactAssessments((ia as ImpactAssessment[]) || []);
      setLoadedOnce(true);
      setUnread(false);

      // Cause ranks (S35 F2, Task 11) — read-only resolve of the discussion
      // sub-contract (mirrors TopCausesPanel/DiscussionPill; never useFlowContract,
      // which can deploy + register from a display path). parentContractId is the
      // initiative id here — QVFlow's own contract is already looked up above via
      // useFlowContract on `parentContractId`.
      try {
        const discRef = parentContractId
          ? await resolveInitiativeStageContract(serverUrl, publicKey, parentContractId, 'discussionContractId')
          : null;
        if (discRef?.contractId) {
          const [comments, votes] = await Promise.all([
            getComments(serverUrl, publicKey, discRef.contractId),
            getCommentVotes(serverUrl, publicKey, discRef.contractId),
          ]);
          setCauses(rankCauses(comments, votes));
        } else {
          setCauses([]);
        }
      } catch (err) { console.error('Failed to resolve causes for QV ballot:', err); setCauses([]); }
    } catch (err) { console.error('Failed to fetch QV data:', err); setUnread(true); }
    finally { setLoading(false); }
  }, [serverUrl, publicKey, contractId, proposalsContractId, proposalsReady, parentContractId, askMine, reads]);

  // Read once the issue says how its vote was set up (it decides whether this reader's open ballot
  // may be asked for). When that changes, `fetchData` changes and is read again.
  useLoadWhenReady(fetchData, isReady && votePlan.state !== 'loading');
  // An open vote (known to be one) also catches up when events may have been lost, and reads again after
  // its own ballot: who voted is on the issue by name. A secret vote does neither: its reads keep
  // their rhythm whatever anyone did.
  const openVote = askMine && secret.status === 'off';
  useContractSync(contractId, fetchData, { catchUp: openVote });
  const unreadOpen = openVote && unread && !loadedOnce;
  useEffect(() => {
    if (!unreadOpen) return undefined;
    const timer = setInterval(() => void fetchData(), 10_000);
    return () => clearInterval(timer);
  }, [unreadOpen, fetchData]);
  // For the read after a ballot: as the vote is by then, which can be minutes after the press.
  const readAfterBallot = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    readAfterBallot.current = openVote || isDemoDataMode() ? fetchData : async () => {};
  }, [openVote, fetchData]);
  // The same events say when the issue's authors make its vote a secret one.
  // The secret ballot's reads keep their rhythm: one per event, no debounce (W0-4).
  useContractSync(contractId, secret.refresh, { debounceMs: 0 });

  const voterIds = ofMembers ? voters.ids : null;
  const counted = ofMembers ? ballotsOf(allAllocations, voterIds ?? []) : allAllocations;
  const notOnList = voterIds ? Object.keys(allAllocations).length - Object.keys(counted).length : 0;

  // ── Build the ballot: join qv (mechanics) + approval (spine), reviewed-only ──
  const qvList = Object.values(qvProposals).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
  const merged: BallotSolution[] = qvList.map((q) => {
    const twin = approvalProposals[q.id];
    const reviews = twin?.expertReviews ?? [];
    const found = twin?.causeId ? causes.find((c) => c.comment.id === twin.causeId) : undefined;
    // Task 14 — author-proposed indicators + expert-validated metrics, deduped
    // (a review can name a metric the author already proposed).
    const metrics = Array.from(new Set([...plainSigns(twin?.metrics), ...reviews.flatMap((rv) => rv.metrics)]));
    return {
      id: q.id,
      text: twin?.text ?? q.text,
      author: twin?.author ?? q.author,
      commitments: twin?.commitments ?? [],
      metrics,
      now: solutionCount(twin?.metrics).now,
      reviewed: reviews.length > 0,
      causeId: twin?.causeId,
      causeText: found?.comment.text,
      causeRank: found?.rank,
      assessments: impactAssessments.filter((a) => a.proposalId === q.id),
    };
  });
  const reviewedList = merged.filter((m) => m.reviewed);
  const openBallot = reviewedList.length > 0 ? reviewedList : merged; // graceful fallback
  // A secret poll fixed its choices when it was opened: the ballot is those, in that order.
  const ballot = sv
    ? sv.poll.labels.flatMap((id) => merged.filter((m) => m.id === id))
    : openBallot;

  // ── The ballot of a vote started with a plan (W1-E, PLAN.md 5.5.3): the plan's frozen list, in its
  // order; a secret poll's every choice, in poll order, found or not, so that each can be reached.
  // Votes started before plans keep the ballot built above, unchanged. ──
  const shownBallot: BallotSolution[] = !planned
    ? ballot
    : sv
      ? sv.poll.labels.map((id) => merged.find((m) => m.id === id)
        ?? { id, text: '', author: '', commitments: [], metrics: [], reviewed: false, assessments: [], missing: true })
      : (plan?.ballot ?? []).flatMap((id) => merged.filter((m) => m.id === id));
  // Solutions that met the plan's rule and are not on its ballot: every member is told.
  const missed = usePlanCheck(plan, votePlan.key, proposalsReady ? proposalsContractId : null, communityId);

  // A secret vote's totals and turnout come from the ballot itself, which this
  // screen reads again every few seconds: the issue's own events say nothing of it.
  // A planned open vote counts the hearts for the solutions on its ballot only.
  const results: Record<string, number> = !sv
    ? (planned && plan ? tallyOnBallot(counted, plan.ballot).totals : openResults)
    : sv.phase === 'results'
      ? Object.fromEntries(sv.poll.labels.map((id, i) => [id, sv.poll.totals[i]]))
      : {};

  // A planned open ballot sends from the vote bar (or the box's slot on a wide screen); its points
  // line is what the page's status region says while hearts change.
  const useBar = planned && !sv;
  const say = (text: string) => (useBar ? pageStatus.say(text) : setAnnounce(text));

  // ── Hearts / quadratic pool ──
  const pool = config.credits_per_voter;
  const spent = Object.values(draft).reduce((sum, h) => sum + heartCost(h), 0);
  const poolUsedPct = pool > 0 ? Math.min((spent / pool) * 100, 100) : 0;
  const canAddHeart = (id: string): boolean => {
    const h = draft[id] || 0;
    return spent + (2 * h + 1) <= pool;
  };
  const sayRow = (id: string, hearts: number, left: number) => {
    if (useBar) return;
    setAnnounce(t('mechanisms.qv.announce', 'Solution {i}. Hearts: {hearts}. Points left: {left} of {pool}.', { i: shownBallot.findIndex((b) => b.id === id) + 1, hearts, left, pool }));
  };
  const addHeart = (id: string) => {
    if (!canAddHeart(id)) { setCapRow(id); say(t('mechanisms.qv.noMorePoints', 'Not enough points left for another heart here.')); return; }
    const h = draft[id] || 0; setCapRow(null); sayRow(id, h + 1, pool - spent - (2 * h + 1));
    setDraft((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  };
  const removeHeart = (id: string) => {
    const now = draft[id] || 0;
    if (now === 0) return;
    setCapRow(null); sayRow(id, now - 1, pool - spent + (2 * now - 1));
    setDraft((prev) => {
      const h = prev[id] || 0;
      if (h <= 1) { const rest = { ...prev }; delete rest[id]; return rest; }
      return { ...prev, [id]: h - 1 };
    });
  };

  const approvingText = t('pathway.vote.closedApproving', 'Voting closed while you were approving your vote. We do not know if it went in. Reload the page to check.');
  const handleSubmitAllocation = async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    setSubmitting(true);
    setOpenCastError(null);
    try {
      const credits: Record<string, number> = {};
      for (const [pid, h] of Object.entries(draft)) if (h > 0) credits[pid] = heartCost(h);
      // Set before the write: on the real layer the contract's update can arrive
      // before the call returns, and the focus effect must already know.
      castHere.current = true;
      await api.allocate(serverUrl, publicKey, contractId, credits);
      // Read again: the demo sends no events, and a real one can be missed (a phone asleep behind
      // the node's page), which left the ballot on screen after the vote was in.
      await readAfterBallot.current();
    } catch (err) {
      castHere.current = false;
      reportError('QVFlow', err);
      if (err instanceof Error && err.name === SECRET_BALLOT_REQUIRED) {
        // The vote was made secret meanwhile, and the issue refused this open ballot: nothing
        // was sent. The hearts are cleared, never carried onto the secret ballot or sent from
        // here; the person places them again there. Reading the issue again shows that ballot.
        setDraft({});
        setCapRow(null);
        setMadeSecret(true);
        void secret.refresh();
      } else if (errorCode(err) === 'too-late') {
        // Voting closed before anything was sent (the issue's adapter holds it back).
        toast.show({ tone: 'error', message: t('mechanisms.qv.endedBefore', 'The vote ended before yours arrived, so it was not counted.') });
      } else if (errorCode(err) === 'time-ran-out') {
        setClosedApproving(true);
        toast.show({ tone: 'error', message: approvingText });
      } else {
        // The hearts stay as set and the button stays enabled: pressing it again is the retry.
        // The vote was ended meanwhile. This card is about to give way to the
        // mandate, so the news goes where it stays readable.
        if (err instanceof Error && /voting is not open/i.test(err.message)) {
          toast.show({ tone: 'error', message: t('mechanisms.qv.endedBefore', 'The vote ended before yours arrived, so it was not counted.') });
        }
        setOpenCastError(t('mechanisms.qv.castFailed', 'We could not confirm your vote. Your hearts are still here. {detail}', { detail: errorText(err, t) }));
      }
      // It may have gone in all the same (its answer lost). Not after a vote made secret: nothing was sent.
      if (!(err instanceof Error && err.name === SECRET_BALLOT_REQUIRED)) await readAfterBallot.current();
    }
    finally { setSubmitting(false); }
  };

  // A secret ballot: made on this device, handed to the ballot boxes. `send`
  // false only makes and keeps it, for a member who hands it in themselves.
  const handleSecretCast = async (send: boolean) => {
    if (!sv) return;
    setSubmitting(true);
    setCastFailed(false);
    try {
      const choices = sv.poll.labels.map((id) => draft[id] || 0);
      const outcome = await castSecretVote(sv.state, sv.papers.communityId, choices, setCastStep, send);
      // This browser already had a ballot for this vote (another tab, or this page left while it was being made): that one stands.
      setCastFailed(noteOfOutcome(outcome, myChoices(sv.state.link, publicKey ?? ''), choices, !!sv.mine));
    } catch (err) {
      console.error('Failed to cast the secret ballot:', err);
      setCastFailed(noteOfError(err, !!sv.mine));
    } finally {
      // However it ended, only what this device holds is looked at again: no node is asked anything now (useSecretVote, `reread`).
      await secret.reread().catch((err: unknown) => console.error('Failed to look at the ballot again:', err));
      setSubmitting(false);
      setCastStep(null);
    }
  };

  // ── Turnout: the people who voted, over the people who can vote (5.5.1) ──
  // Of the people who may vote, as the box counts them, once they are known.
  const allocators = sv ? sv.poll.cast : votersAmong(counted, voters.ids) ?? Object.keys(counted).length;
  // A secret vote's voters are the people on its list, fixed when it was set up; an open vote's are the
  // members who may vote (unknown until every member's trust is: no line until then), or a members vote's list.
  const voterCount = sv ? sv.state.commitments.length : communityId ? (voters.ids?.length ?? 0) : communityMemberCount;
  const turnoutPct = voterCount > 0 ? Math.round((allocators / voterCount) * 100) : 0;

  // The issue page's box says a secret vote's numbers from this screen's one reading of it (the
  // one useSecretVote of the page): the same for every member, and nothing more is read for them.
  const secretFacts = useMemo<BoxFacts | null>(() => (sv ? {
    // "You voted" only once the ballot is in, or every box took it and none is away now (release test, 31 December 2026).
    voted: ballotIsIn(sv.mine, sv.readAt, secret.boxesAway),
    ballotWaiting: !!sv.mine && !ballotIsIn(sv.mine, sv.readAt, secret.boxesAway),
    voters: sv.poll.cast,
    roll: sv.state.commitments.length,
    closesAt: new Date(sv.poll.closesAt * 1000).toISOString(),
    // The box's "Results after {date}" names the same time as this screen's.
    resultsAt: new Date(sv.poll.opensAt * 1000).toISOString(),
    counted: sv.phase === 'results',
    closed: sv.phase !== 'open',
    onList: sv.enrolment !== 'left-out',
  } : null), [sv, secret.boxesAway]);
  useEffect(() => {
    onSecretFacts?.(secretFacts);
  }, [onSecretFacts, secretFacts]);
  useEffect(() => () => onSecretFacts?.(null), [onSecretFacts]);

  // ── Region breakdown of a solution's votes (sqrt(credits) = whole votes) ──
  const regionBreakdown = (id: string): Partial<Record<RegionId, number>> => {
    const out: Partial<Record<RegionId, number>> = {};
    for (const [voter, alloc] of Object.entries(counted)) {
      const credits = alloc[id];
      if (!credits) continue;
      const region = regionOf(profiles[voter]?.country);
      out[region] = (out[region] || 0) + Math.sqrt(credits);
    }
    return out;
  };

  const topTotal = Math.max(1, ...shownBallot.map((s) => results[s.id] || 0));
  // Results that can be compared (22 Dec 2026): a solution keeps its ballot number after sorting,
  // and equal totals are a tie, never a leader picked by order. Totals are compared as they
  // are shown, in whole hearts: "Hearts: 56" is never "ahead" of another "Hearts: 56".
  const ballotNo = new Map(shownBallot.map((s, i) => [s.id, i + 1]));
  const r1 = (x: number) => Math.round(x);
  // Region counts in whole hearts that add up to the total shown (largest remainder).
  const wholeParts = (parts: number[], sum: number): number[] => {
    const out = parts.map(Math.floor);
    let left = sum - out.reduce((a, b) => a + b, 0);
    if (left < 0 || left > parts.length) return parts.map(Math.round);
    const order = parts.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
    for (const [, i] of order) { if (left-- <= 0) break; out[i] += 1; }
    return out;
  };
  const top = Math.max(0, ...shownBallot.map((s) => r1(results[s.id] || 0)));
  const leaders = top > 0 ? shownBallot.filter((s) => r1(results[s.id] || 0) === top).length : 0;

  const authorName = (key: string): string => displayNameFor(profiles[key], key);
  const reviewedTag = real
    ? t('pathway.solutions.hasReview', 'has a review')
    : t('mechanisms.qv.expertReviewed', 'has an expert review');

  const recounted = useRecount(sv);

  // ── How the vote was set up, as this screen says it (5.5.1, Vote rows) ──
  const fmt = useMemo(() => pathwayFormat(locale), [locale]);
  // As the issue's box writes them, on the same page: with the day and the time zone.
  const secretDate = (seconds: number): string => fmt.time(new Date(seconds * 1000).toISOString());
  const line = (m: Msg): string => msgText(t, tn, m);
  // A fixed closing time of an open vote: the ballot goes at that moment, by a timer.
  const fixedClose = useBar && plan?.rules.close === 'fixed' && !!votePlan.closesAt;
  const closedNow = usePast(fixedClose ? votePlan.closesAt : null);
  const closeDate = votePlan.closesAt ? fmt.time(votePlan.closesAt) : '';
  const change = fixedClose ? votePlan.lastChange : null;
  const personName = usePersonNames(change ? [change.by] : [], communityId);
  // A vote planned as secret whose ballot is not linked yet: no open ballot is offered meanwhile.
  const settingUp = planned && plan?.mode === 'secret' && secret.status === 'off';
  const standing = setUpStanding(awaited, secret.noLinkAt);
  // A plan this app cannot read (or an issue it could not read): no open ballot, never a guess.
  const unreadable = (votePlan.state === 'unreadable' || votePlan.state === 'error') && !sv;
  // On a planned secret vote, a member the list left out follows the result instead of a ballot.
  const leftOut = planned && !!sv && sv.phase === 'open' && sv.enrolment === 'left-out';
  // What this device sent, from its own receipts only: never asked of a node.
  const mine = sv?.mine ?? null;
  const mineHearts: Record<string, number> = sv && mine ? Object.fromEntries(sv.poll.labels.map((id, i) => [id, mine.choices[i] || 0])) : {};
  // A planned secret vote says "You voted. Results after {date}." where the notice would say the ballot is in the box.
  const mineInBox = planned && !!sv && !!mine && mine.recorded && sv.phase !== 'results';
  const seeResults = planned && !!plan?.rules.resultsAfterVoting;
  // Why the last try came to nothing, as long as that is still true.
  const castNote = sv && castFailed && noteStands(castFailed, sv.phase, !!mine?.recorded) ? castFailed : null;

  // What this screen shows: the ballot to fill in, or the solutions with (once they may be seen) their totals.
  const showBallot = settingUp || unreadable
    ? false
    : sv ? sv.phase === 'open' && !sv.mine && !leftOut : !hasVoted && !closedNow;
  // Without a members vote's list there is nothing to count: no totals and no winner.
  const showResults = ofMembers ? voterIds !== null : !sv || sv.phase === 'results';
  const canCast = !sv || (canCastSecretVote(sv) && secret.boxesReady);
  const sendWait = sv ? sendWaitsFor(secret) : null;
  // A secret ballot goes sealed between two boxes or waits (Eston, 26 December 2026): the boxes it waits for, by name.
  const waitingForBoxes = sv && showBallot ? secret.waitingFor.map((url) => { try { return new URL(url).host; } catch { return url; } }) : [];
  const refreshAll = async () => { await Promise.all([secret.refresh(), fetchData()]); };
  // After the planned set-up or its change to an open vote: the issue's plan is read again too (demo has no events).
  const afterSetUp = async () => { await refreshAll(); votePlan.retry(); };

  // The line under the ballot: who ends the vote, and when.
  const closeNote: string | null = !movers.loaded
    ? null
    : fixedClose
      ? line(movers.isMover
        ? (closedNow ? BOX.voteClosed(closeDate) : BOX.voteCloses(closeDate))
        : (closedNow ? BOX.voteFixedPast(closeDate) : BOX.voteFixed(closeDate)))
      : useBar && plan?.rules.close === 'advisory' && votePlan.closesAt
        ? line(movers.isMover ? BOX.votePlannedClose(closeDate) : BOX.voteAdvisory(closeDate, movers.names))
        : !movers.isMover
          ? t('pathway.vote.noClose', 'Only {mover} can end the vote. No closing time was set.', { mover: movers.names })
          : movers.others
            ? t('pathway.vote.noCloseYouAndOthers', 'Only you and {names} can end the vote. No closing time was set.', { names: movers.others })
            : t('pathway.vote.noCloseYou', 'Only you can end the vote. No closing time was set.');
  // The closing time at the top of a planned open ballot.
  const headerClose: string | null = !useBar || !votePlan.closesAt
    ? null
    : plan?.rules.close === 'fixed' ? line(BOX.voteCloses(closeDate)) : line(BOX.votePlannedClose(closeDate));

  // Who can vote, said on the ballot of a real issue. A secret vote of verified members says it by its
  // voter list alone (below): not every verified member need be on it.
  const community = communityName || t('pathway.mandate.theCommunity', 'the community');
  let whoCanVote: string | null = null;
  if (real && communityId && voters.status === 'ready') {
    if (voters.who === 'members' && voters.listed !== null) {
      const roll = sv ? sv.state.commitments.length : voters.listed;
      whoCanVote = line(roll < voters.listed ? VOTERS.ballotPapers(roll, voters.listed, community) : VOTERS.ballotMembers(voters.listed, community));
    } else if (!sv && voters.rule === 'verified') whoCanVote = line(VOTERS.ballotVerified(community));
  }

  const turnoutFooter = (
    <div className={styles.turnout}>
      {/* Turnout counted in people (22 Dec 2026): one figure per person who can vote up to 100, a true bar above that.
          A secret vote's figures say nothing about any one person; only the device that voted marks itself. */}
      {voterCount > 0 && (
        <p className={styles.turnoutCount}>
          {line(sv ? BOX.voteVotedRoll(allocators, voterCount) : BOX.voteVoted(allocators, voterCount))}
        </p>
      )}
      {voterCount > 0 && voterCount <= 100 ? (
        <PeopleCount
          total={voterCount}
          solid={Math.min(allocators, voterCount)}
          size={10}
          youState={!sv && (hasVoted || canCast) ? (hasVoted ? 'in' : 'notYet') : planned && sv && ballotIsIn(mine, sv.readAt, secret.boxesAway) ? 'in' : undefined}
        />
      ) : voterCount > 100 ? (
        <ProgressBar size="md" variant="neutral" value={turnoutPct} label={t('mechanisms.qv.turnoutLabel', 'Members who have voted')} />
      ) : null}
      <div className={styles.turnoutNote}>
        {sv
          ? sv.phase === 'open'
            ? t('mechanisms.secret.closesNote', 'Voting closes {date}.', { date: secretDate(sv.poll.closesAt) })
            : t('mechanisms.secret.closedNote', 'Voting closed {date}.', { date: secretDate(sv.poll.closesAt) })
          : closeNote}
        {change && <> {line(BOX.closeMoved(fmt.time(change.closesAt), personName(change.by)))}</>}
        {/* While ballots can still be made: afterwards the members change, and the figure would drift. */}
        {/* The crowd leaves out who has no ballot paper; in a members vote all the listed members may vote. */}
        {sv?.crowd && sv.phase === 'open' && (
          <> {t('mechanisms.secret.listNote', 'On the voter list: {n} of the {m} members who may vote.', { n: sv.crowd.peers, m: Math.max((plan?.v === 2 && voters.listed) || sv.crowd.electorate, sv.crowd.peers) })}</>
        )}
        {/* The count is of ballots on the record; boxes hold ballots and hand them in together. Said to every
            member alike, whether or not they voted: it tells nobody's choice to anyone. */}
        {sv && sv.phase === 'open' && (
          <> {t('mechanisms.secret.countLags', 'This counts ballots on the public record. The ballot boxes hand ballots in together, a few at a time or shortly before voting closes, so a ballot can take a while to show here.')}</>
        )}
        {notOnList > 0 && <> {line(VOTERS.notOnList(notOnList))}</>}
        {recounted === 'agrees' && <> {t('mechanisms.secret.recountAgrees', 'Counted again on this device: every ballot checks out and the totals match.')}</>}
      </div>
      {recounted === 'differs' && (
        <Banner tone="error">
          {t('mechanisms.secret.recountDiffers', 'This device counted the ballots again and got a different result from the one shown here. Do not rely on it. Tell the organiser and the box stewards.')}
        </Banner>
      )}
    </div>
  );

  // Folded by default (S19 M2): the per-solution bars stay visible — the key is
  // reference material, not the signal itself.
  const regionKey = (
    <details className={styles.dcard}>
      <summary className={styles.dsummary}>
        <span>{t('mechanisms.qv.regionKeyToggle', 'Region colour key')}</span>
        <ChevronDown size={16} className={styles.chev} aria-hidden />
      </summary>
      <div className={styles.keygrid}>
        {REGIONS.map((rg) => (
          <div key={rg.id} className={styles.keyitem}>
            <span className={styles.sw} style={{ backgroundColor: regionColorVar(rg.id) }} aria-hidden="true" />
            {t(`region.${rg.id}`, rg.label)}
          </div>
        ))}
      </div>
    </details>
  );

  // A solution's folds: its measures, metrics and impact assessments.
  const folds = (s: BallotSolution) => (
    <>
      {s.commitments.length > 0 && (
        <details className={styles.dcard}>
          <summary className={styles.dsummary}>
            <span>{votePlan.short ? t('pathway.solutions.whoDoesWhat', 'Who does what') : t('mechanisms.qv.measuresN', 'Who does what ({n})', { n: s.commitments.length })}</span>
            <ChevronDown size={16} className={styles.chev} aria-hidden />
          </summary>
          <div className={styles.dinner}><ul>{s.commitments.map((x, k) => <li key={k}>{x}</li>)}</ul></div>
        </details>
      )}
      {(s.metrics.length > 0 || !!s.now) && (
        <details className={styles.dcard}>
          <summary className={styles.dsummary}>
            <span>{s.now ? t('council.s.countHeading', 'What we will count') : t('mechanisms.qv.metricsN', 'Metrics ({n})', { n: s.metrics.length })}</span>
            <ChevronDown size={16} className={styles.chev} aria-hidden />
          </summary>
          <div className={styles.dinner}><ul>{s.metrics.map((x, k) => <li key={k}>{x}</li>)}{!!s.now && <li>{t('council.s.whenAdded', 'When it was added: {now}', { now: s.now })}</li>}</ul></div>
        </details>
      )}
      {s.assessments.length > 0 && (
        <details className={styles.dcard}>
          <summary className={styles.dsummary}>
            <span>{t('impact.foldN', 'Impact assessments ({n})', { n: s.assessments.length })}</span>
            <ChevronDown size={16} className={styles.chev} aria-hidden />
          </summary>
          <div className={styles.dinner}>
            {s.assessments.map((a, k) => (
              <ImpactAssessmentCard key={a.author} assessment={a} index={k + 1} />
            ))}
          </div>
        </details>
      )}
    </>
  );
  const solText = (s: BallotSolution, id?: string) => (
    <p className={styles.solText} id={id}>
      {s.missing ? t('pathway.vote.unknownChoice', 'This app could not load this solution. It is still on the ballot.') : s.text}
    </p>
  );
  const cause = (s: BallotSolution) => (
    <CauseLine
      className={styles.causeChip}
      causeId={s.causeId}
      causeText={s.causeText}
      causeRank={s.causeRank}
      causesLoaded={causes.length > 0}
    />
  );

  if (hasError) return (
    <div className={styles.loading}>
      <p>{errorMessage || t('mechanisms.qv.setupError', 'Failed to set up voting.')}</p>
      <Button variant="secondary" size="sm" onClick={retry}>{t('common.retry', 'Try again')}</Button>
    </div>
  );
  if (isDeploying || !isReady) return (
    <div className={styles.loading}>{statusMessage || t('mechanisms.qv.settingUp', 'Setting up voting…')}</div>
  );
  if (secret.status === 'error') return (
    <div className={styles.loading}>
      <p>{t('mechanisms.secret.unreachable', 'This issue has a secret vote. It cannot be reached right now. Try again in a minute.')}</p>
      <Button variant="secondary" size="sm" onClick={() => void secret.refresh()}>{t('common.retry', 'Try again')}</Button>
    </div>
  );
  if (secret.status === 'unusable') return (
    <div className={styles.loading}>
      <p>{t('mechanisms.secret.unusable', 'This issue has a secret vote that this app cannot open. You cannot vote on it here.')}</p>
    </div>
  );
  if (unread && !loadedOnce) return (
    <div className={styles.loading}>
      <p role="status">{t('pathway.vote.unread', 'We could not read this vote just now, so no ballot is shown. Check your connection and try again.')}</p>
      <Button variant="secondary" size="sm" loading={loading} onClick={() => void fetchData()}>{t('common.retry', 'Try again')}</Button>
    </div>
  );
  if (secret.status === 'loading' || votePlan.state === 'loading' || (ofMembers && voters.status === 'loading') || (loading && !loadedOnce)) return <div className={styles.loading}>{t('common.loading', 'Loading…')}</div>;

  // The old "Make it secret" card, for issues with no plan; the planned set-up, for a vote planned as secret.
  // Every open ballot stands in its way, whoever sent it: the issue refuses the link then.
  const ballotsSent = sv ? sv.poll.cast : Object.keys(allAllocations).length;
  const organizer = secret.offered && communityId && parentContractId && (!planned || settingUp) && !unreadable ? (
    <SecretVoteOrganizer
      initiativeId={parentContractId}
      communityId={communityId}
      canSetUp={secret.status === 'off' && ballotsSent === 0}
      solutionIds={openBallot.map((s) => s.id)}
      credits={pool}
      onChanged={afterSetUp}
      plan={settingUp ? plan : null}
      openBallots={ballotsSent}
    />
  ) : null;

  if (settingUp || unreadable) {
    return (
      <div className={styles.container}>
        {organizer}
        {settingUp ? (
          <Banner tone="info">
            {standing === 'never'
              // Its planned close has passed and no ballot was ever set up: nobody can vote until an author sets a new time.
              ? `${t('council.v.neverSetUp', 'The secret vote was never set up, so no vote was held.')} ${t('council.v.setUpAgain', 'An author can still set it up, with a new closing time.')}`
              : standing === 'reading'
                ? t('common.loading', 'Loading…')
                : t('pathway.vote.settingUp', 'The secret vote is being set up. You can vote once it opens.')}
          </Banner>
        ) : (
          <Banner tone="warning">
            {t('pathway.vote.planUnreadable', 'We could not read how this vote was set up, so no ballot is shown. Try again, or reload the page.')}
            <div>
              <Button variant="secondary" size="sm" onClick={votePlan.retry}>{t('common.retry', 'Try again')}</Button>
            </div>
          </Banner>
        )}
      </div>
    );
  }

  const shownMine = sv ? !!sv.mine : hasVoted;
  // "Your vote" on a secret ballot comes from this device's own receipts; an open one from the issue.
  const openHearts = heartsToShow(myAllocation, draft);
  const myHeartsOf = (id: string): number => (sv ? mineHearts : openHearts)[id] || 0;
  const castNoteId = `${instanceId}-castnote`;
  // Where a sent vote went, said under "You voted", because the ballot paper note and the
  // word "ballot box" left a tester unsure whether a vote had landed (25 Dec 2026).
  const openVoteWhere = t('pathway.vote.openWhere', 'Your vote is in. This vote is not secret, so your hearts are kept on the issue itself, under your name. It does not matter which browser you used, and no ballot box takes part.');
  // Only for a ballot this page sent: one made here and handed in by hand went to a box page its owner chose.
  const secretVoteWhere = t('pathway.vote.secretWhere', 'This page handed your ballot to the ballot boxes for you. There is no box app to open and no box to choose: the page does that itself.');

  // A ballot on its way: each real step, the time on the current one, and a request to stay (WaitSteps).
  const CAST_STEPS: VoteStep[] = ['checking', 'preparing', 'sending'];
  const castWait = castStep && (
    <WaitSteps
      steps={[
        t('mechanisms.secret.stepChecking', 'Checking the vote with the ballot boxes'),
        t('mechanisms.secret.stepPreparing', 'Making your ballot. This can take a few seconds…'),
        t('mechanisms.secret.stepSending', 'Handing it to the ballot boxes…'),
      ]}
      at={CAST_STEPS.indexOf(castStep)}
      note={t('pathway.vote.waitNote', 'Keep this page open until your ballot is handed in. It can take a minute or two.')}
    />
  );

  return (
    <div className={styles.container}>
      {organizer}
      {/* The boxes say voting has closed: the notice would still offer to send the ballot. */}
      {sv && !leftOut && !mineInBox && castNote !== 'tooLate' && (
        <SecretVoteNotice view={sv} onChanged={refreshAll} onLocalChange={secret.rereadPapers} onSendAgain={() => handleSecretCast(true)} sending={submitting} away={secret.boxesAway} lost={secret.ballotsLost} />
      )}
      {/* Sending a kept ballot again, from the notice: the ballot form is not on screen, so the steps show here. */}
      {sv && !showBallot && castWait}
      {leftOut && <Banner tone="info">{line(BOX.notOnList())}</Banner>}
      {waitingForBoxes.length > 0 && secret.gettingReady && (
        <Banner tone="info">
          {t('council.v.boxesGettingReady', 'The ballot boxes are getting ready for this vote. This usually takes a few seconds. This page checks by itself, and you can send your vote once they are ready.')}
        </Banner>
      )}
      {waitingForBoxes.length > 0 && !secret.gettingReady && (
        <Banner tone="warning">
          {tn('mechanisms.secret.waitingForBoxes', waitingForBoxes.length, {
            one: 'This secret vote is waiting for a ballot box: {boxes} has not taken it on yet. A secret ballot only goes in sealed between two boxes, so you can vote once it does. This page checks again every minute.',
            other: 'This secret vote is waiting for its ballot boxes: {boxes} have not taken it on yet. A secret ballot only goes in sealed between two boxes, so you can vote once they do. This page checks again every minute.',
          }, { boxes: fmt.list(waitingForBoxes) })}
        </Banner>
      )}
      {missed.length > 0 && (
        <Banner tone="warning">{t('pathway.vote.planMismatch', 'This ballot leaves out a solution that met the rule.')}</Banner>
      )}
      {castNote && (
        <Banner tone={castNote === 'closed' || castNote === 'tooLate' || castNote === 'earlier' ? 'warning' : 'error'}>
          {{
            repeated: t('mechanisms.secret.castRepeated', 'This vote carries the same mark as an earlier vote you took part in, which must never happen: a ballot made here could be matched with your earlier one. This app will not make it. Tell the organiser.'),
            differ: t('mechanisms.secret.castDiffer', 'Something about this vote does not add up: it does not look the same here as to the ballot boxes, or it was not set up the way the ballot sets votes up. No ballot was made. Someone may be trying to pick out voters. Tell the organiser and the box stewards.'),
            unchecked: t('mechanisms.secret.castUnchecked', 'Both ballot boxes have to confirm this vote before a ballot is made, and one has not yet. No ballot was made. Try again in a few minutes.'),
            unsent: t('mechanisms.secret.castUnsent', 'A ballot box did not take its part of your ballot. The ballot is kept on this device, sealed. Send it again: it counts only once.'),
            failed: t('mechanisms.secret.castFailed', 'Your ballot could not be made. Check your connection and try again.'),
            closed: t('pathway.vote.closedUnsent', 'Your hearts were not sent before voting closed.'),
            tooLate: t('mechanisms.secret.castClosed', 'Voting has closed: the ballot boxes take no more ballots for this vote.'),
            earlier: t('mechanisms.secret.castEarlier', 'This browser had already made your ballot for this vote, so no second one was made. The hearts you placed just now are not in it.'),
          }[castNote]}
        </Banner>
      )}
      {!sv && !hasVoted && openCastError && <Banner tone="error">{openCastError}</Banner>}
      {madeSecret && showBallot && (
        <Banner tone="warning">
          {t('pathway.vote.madeSecret', 'Your hearts were not sent: this vote was just made secret. Place them again on the secret ballot.')}
        </Banner>
      )}
      {showBallot ? (
        <>
          {/* One ballot-header block: open-status line, live support meter, and the
              folded how-hearts-work prose (S19 M2 recomposition). */}
          <div className={styles.guide}>
            <div className={styles.status} role="status">
              <span className={styles.dot} aria-hidden="true" />
              {sv
                ? tn('pathway.vote.secretStatusOpen', shownBallot.length, { one: 'Secret vote open · 1 solution', other: 'Secret vote open · {n} solutions' })
                : tn('pathway.vote.statusOpen', shownBallot.length, { one: 'Voting open · 1 solution', other: 'Voting open · {n} solutions' })}
            </div>
            {headerClose && <p className={styles.hint}>{headerClose}</p>}
            {whoCanVote && <p className={styles.hint}><CommunityText text={whoCanVote} name={communityName} communityId={communityId} /></p>}
            <ProgressBar
              size="md"
              value={poolUsedPct}
              label={t('mechanisms.qv.supportUsed', 'Voting points used')}
            />
            <div className={styles.guideMeta}>
              <span className={styles.hint}>
                {t('mechanisms.qv.pointsLeft', '{left} of {pool} points left', { left: pool - spent, pool })}
              </span>
              <button
                type="button"
                className={styles.guideToggle}
                aria-expanded={guideOpen}
                onClick={() => setGuideOpen((o) => !o)}
              >
                {t('mechanisms.qv.guideToggle', 'How hearts work')}
                <ChevronDown size={16} className={styles.chev} aria-hidden />
              </button>
            </div>
            {guideOpen && (
              <div className={styles.guideBody}>
                <p className={styles.guideText}>
                  {t('mechanisms.qv.guide', 'Give hearts to the solutions you support. Each extra heart on the same solution costs more points: 1, then 3, then 5, then 7. Everyone has the same number of points.')}
                </p>
                {/* Who can see the hearts is said once, above "Send my vote"; a secret vote with no plan keeps its line here. */}
                {sv && !planned && <FactList lines={secretDisclosureLines(t)} className={styles.guidePrivacy} />}
              </div>
            )}
            {!sv && !planned && reviewedList.length > 0 && merged.length > reviewedList.length && (
              <p className={styles.hint}>
                {real
                  ? t('pathway.vote.offBallotNoReview', 'Left off this ballot because they have no review: {n}.', { n: merged.length - reviewedList.length })
                  : t('mechanisms.qv.notOnBallot', 'Solutions left off this ballot because no expert has reviewed them: {n}. An expert here is someone at least one person has named as one. Nobody checks it.', { n: merged.length - reviewedList.length })}
              </p>
            )}
          </div>

          <ul className={styles.ballot}>
          {shownBallot.map((s, i) => {
            const hearts = draft[s.id] || 0;
            const numId = `${instanceId}-n-${s.id}`;
            const textId = `${instanceId}-t-${s.id}`;
            const heartsBlock = (
              <>
                <div className={styles.heartsBar} role="group" aria-labelledby={numId} aria-describedby={textId}>
                  <button
                    type="button"
                    className={styles.stepper}
                    onClick={() => removeHeart(s.id)}
                    aria-disabled={hearts === 0}
                    aria-label={t('pathway.vote.takeHeartFrom', 'Take a heart from: {start}', { start: firstWords(s.text) || t('mechanisms.qv.solutionN', 'Solution {i} of {n}', { i: i + 1, n: shownBallot.length }) })}
                  >
                    <Minus size={16} />
                  </button>
                  <div className={styles.hearts} role="img" aria-label={t('mechanisms.qv.heartsAria', 'Hearts: {n}', { n: hearts })}>
                    {hearts === 0
                      ? <Heart size={18} className={styles.heartEmpty} aria-hidden="true" />
                      : Array.from({ length: hearts }).map((_, k) => (
                          <Heart key={k} size={18} className={styles.heartFilled} fill="currentColor" aria-hidden="true" />
                        ))}
                  </div>
                  <button
                    type="button"
                    className={styles.stepper}
                    onClick={() => addHeart(s.id)}
                    aria-disabled={!canAddHeart(s.id)}
                    aria-label={t('pathway.vote.addHeartTo', 'Add a heart to: {start}', { start: firstWords(s.text) || t('mechanisms.qv.solutionN', 'Solution {i} of {n}', { i: i + 1, n: shownBallot.length }) })}
                  >
                    <Plus size={16} />
                  </button>
                </div>
                <p className={styles.nextHeart}>{t('mechanisms.qv.nextHeart', 'Points for the next heart: {n}', { n: 2 * hearts + 1 })}</p>
                {capRow === s.id && <p className={styles.capNote}>{t('mechanisms.qv.noMorePoints', 'Not enough points left for another heart here.')}</p>}
              </>
            );
            const byline = s.author ? (
              <div className={styles.solByline}>
                <UserIdentity name={authorName(s.author)} countryCode={profiles[s.author]?.country} size="sm" />
              </div>
            ) : null;
            return (
              <li key={s.id} className={styles.sol} data-pathway={i === 0 ? 'first-item' : undefined}>
                <div className={styles.solHead}>
                  <span className={styles.solNum} id={numId}>{t('mechanisms.qv.solutionN', 'Solution {i} of {n}', { i: i + 1, n: shownBallot.length })}</span>
                  {s.reviewed && <span className={styles.reviewed}>{reviewedTag}</span>}
                </div>
                {planned ? (
                  // A planned ballot reads text first, then who wrote it and what it answers, then the hearts.
                  <>
                    {solText(s, textId)}
                    {byline}
                    {cause(s)}
                    {heartsBlock}
                  </>
                ) : (
                  <>
                    {heartsBlock}
                    {solText(s, textId)}
                    {byline}
                    {cause(s)}
                  </>
                )}
                {folds(s)}
              </li>
            );
          })}
          </ul>
          <p className={styles.srOnly} role="status">{announce}</p>

          {/* The plain truth at the button, said once before sending. The button is described by it. */}
          <div id={castNoteId} className={styles.castNote}>
            {/* One fact per line, each led by its label (26 Dec 2026): secret or not, then that it is final. */}
            <FactList
              lines={[
                ...(sv
                  ? (planned ? secretDisclosureLines(t) : [])
                  : [t('pathway.vote.factOpen', 'Not secret: anyone who can read this issue can see who gave hearts to what.')]),
                t('pathway.vote.factFinal', 'Final: you cannot change your vote after you send it.'),
              ]}
            />
            {sv && sv.enrolment === 'elsewhere' && !sv.mine && (
              <p>{t('mechanisms.secret.sendNeedsPaper', 'Sending waits for your ballot paper: see the note at the top of this vote.')}</p>
            )}
            {sendWait === 'checking' && <p>{t('mechanisms.secret.sendWaitsBoxes', 'Sending waits until the ballot boxes have confirmed this vote.')}</p>}
            {sendWait === 'voters' && <p>{t('mechanisms.secret.sendWaitsVoters', 'Sending waits while this page reads who may vote.')}</p>}
            {sendWait === 'voters-unknown' && (
              <>
                <p>{t('mechanisms.secret.sendNoVoters', 'Sending waits: this page could not read who may vote, so it cannot check the voter list.')}</p>
                <Button variant="secondary" size="sm" onClick={() => void secret.voters.retry()}>{t('common.retry', 'Try again')}</Button>
              </>
            )}
            {spent === 0 && <p>{t('mechanisms.qv.castNote.none', 'Give at least one heart to vote.')}</p>}
          </div>
          {useBar ? (
            <VoteBar
              used={spent}
              pool={pool}
              canSend={spent > 0 && canCast}
              sending={submitting}
              onSend={() => void inTap(handleSubmitAllocation)}
              describedBy={castNoteId}
            />
          ) : (
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={sv ? () => void handleSecretCast(true) : () => void inTap(handleSubmitAllocation)}
              loading={submitting}
              disabled={spent === 0 || !canCast}
              aria-describedby={castNoteId}
            >
              {sv ? t('mechanisms.secret.sealAndSend', 'Seal and send my vote') : t('pathway.vote.send', 'Send my vote')}
            </Button>
          )}
          {sv && (
            <div className={styles.secretCast}>
              {castWait}
              <Button variant="ghost" size="sm" onClick={() => void handleSecretCast(false)} disabled={submitting || spent === 0 || !canCast}>
                {t('mechanisms.secret.makeOnly', 'Make my ballot without sending it')}
              </Button>
              <p className={styles.hint}>
                {t('mechanisms.secret.makeOnlyHint', 'For handing it in yourself, for example through Tor Browser.')}
              </p>
            </div>
          )}

          {turnoutFooter}
        </>
      ) : (
        <>
          {!sv && !planned && (
            <div className={styles.votedHead} ref={votedRef} tabIndex={-1}>
              <div className={styles.status} role="status">
                <Heart size={18} fill="currentColor" aria-hidden="true" className={styles.votedIcon} />
                {t('mechanisms.qv.statusVoted', 'You’ve voted')}
              </div>
              <p className={styles.statusSub}>{t('pathway.vote.youGaveHearts', 'Solutions you gave hearts to: {n} of {total}.', { n: Object.keys(openHearts).length, total: shownBallot.length })}</p>
              <p className={styles.statusSub}>{t('mechanisms.qv.votedSub', 'You cannot change your vote. Results so far are below.')}</p>
              {real && <p className={styles.statusSub}>{openVoteWhere}</p>}
            </div>
          )}
          {!sv && planned && (
            <div className={styles.votedHead} ref={votedRef} tabIndex={-1}>
              <div className={styles.status} role="status">
                {hasVoted && <Heart size={18} fill="currentColor" aria-hidden="true" className={styles.votedIcon} />}
                {hasVoted
                  ? line(seeResults && !closedNow ? BOX.voteYouVotedResults() : BOX.voteYouVoted())
                  : line(BOX.voteClosed(closeDate))}
              </div>
              {hasVoted && (
                <p className={styles.statusSub}>{t('pathway.vote.youGaveHearts', 'Solutions you gave hearts to: {n} of {total}.', { n: Object.keys(openHearts).length, total: shownBallot.length })}</p>
              )}
              {unsent && (
                <p className={styles.statusSub}>{closedApproving ? approvingText : t('pathway.vote.closedUnsent', 'Your hearts were not sent before voting closed.')}</p>
              )}
              {hasVoted && real && !closedNow && <p className={styles.statusSub}>{openVoteWhere}</p>}
            </div>
          )}
          {sv && mineInBox && (
            // Said only from this device's own receipts: nothing about who voted is asked of a node.
            <div className={styles.votedHead}>
              <div className={styles.status} role="status">
                <Heart size={18} fill="currentColor" aria-hidden="true" className={styles.votedIcon} />
                {line(BOX.voteYouVotedSecret(fmt.time(new Date(sv.poll.opensAt * 1000).toISOString())))}
              </div>
              {(mine?.sentAt ?? 0) > 0 && <p className={styles.statusSub}>{secretVoteWhere}</p>}
            </div>
          )}

          <ul className={styles.ballot}>
          {(showResults ? [...shownBallot].sort((a, b) => r1(results[b.id] || 0) - r1(results[a.id] || 0)) : shownBallot).map((s, i) => {
            const total = results[s.id] || 0;
            const breakdown = regionBreakdown(s.id);
            const myHearts = myHeartsOf(s.id);
            const people = Object.values(counted).filter((a) => (a[s.id] || 0) > 0).length;
            const place = top > 0 && r1(total) === top
              ? leaders > 1
                ? t('mechanisms.qv.tiedFirst', 'tied for first')
                : sv?.phase === 'results' || closedNow ? t('mechanisms.qv.mostHearts', 'most hearts') : t('mechanisms.qv.aheadSoFar', 'most hearts so far')
              : '';
            const regionParts = [...REGIONS.map((rg) => ({ id: rg.id, label: t(`region.${rg.id}`, rg.label) })), { id: 'other' as RegionId, label: t('mechanisms.qv.regionOther', 'Other') }]
              .filter((rg) => (breakdown[rg.id] || 0) > 0);
            const partShown = wholeParts(regionParts.map((rg) => breakdown[rg.id] || 0), Math.round(total));
            return (
              <li key={s.id} className={styles.sol} data-pathway={i === 0 ? 'first-item' : undefined}>
                <div className={styles.solHead}>
                  <span className={styles.solNum}>{t('mechanisms.qv.solutionN', 'Solution {i} of {n}', { i: ballotNo.get(s.id) ?? 0, n: shownBallot.length })}</span>
                  {s.reviewed && <span className={styles.reviewed}>{reviewedTag}</span>}
                </div>
                {solText(s)}
                {shownMine && (
                  <div className={styles.yourVote}>
                    <span className={styles.yourVoteLbl}>{t('mechanisms.qv.yourVote', 'Your vote')}</span>
                    <span className={styles.yourVoteHearts} role={myHearts === 0 ? undefined : 'img'} aria-label={myHearts === 0 ? undefined : t('mechanisms.qv.heartsAria', 'Hearts: {n}', { n: myHearts })}>
                      {myHearts === 0 ? <span className={styles.noHearts}>{t('mechanisms.qv.noHeartsMine', 'No hearts from you')}</span> : Array.from({ length: myHearts }).map((_, k) => (
                        <Heart key={k} size={16} fill="currentColor" aria-hidden="true" />
                      ))}
                    </span>
                  </div>
                )}
                {showResults && (
                  <>
                    <div className={styles.regbar} aria-hidden="true">
                      {sv ? (
                        // A secret ballot names no voter, so there is no breakdown by region: one plain bar.
                        <span className={styles.plainBar} style={{ width: `${(total / topTotal) * 100}%` }} />
                      ) : (
                        // The bar's length is this solution's hearts against the top result; regions share it.
                        <span className={styles.regfill} style={{ width: `${(total / topTotal) * 100}%` }}>
                          {regionParts.map((rg) => (
                            <span key={rg.id} style={{ flexGrow: breakdown[rg.id] || 0, backgroundColor: regionColorVar(rg.id) }} />
                          ))}
                        </span>
                      )}
                    </div>
                    <div className={styles.rescount}>
                      <span>
                        {sv
                          ? t('mechanisms.qv.votesCount', 'Hearts: {n}', { n: Math.round(total) })
                          : t('mechanisms.qv.resultLine', 'Hearts: {hearts}. People: {people}.', { hearts: Math.round(total), people })}
                      </span>
                      {place ? <strong>{place}</strong> : null}
                    </div>
                    {!sv && regionParts.length > 0 && (
                      <p className={styles.regline}>
                        {t('mechanisms.qv.byRegion', 'By region:')}{' '}
                        {regionParts.map((rg, k) => (
                          <span key={rg.id} className={styles.regpart}>
                            <span className={styles.regsw} style={{ backgroundColor: regionColorVar(rg.id) }} aria-hidden="true" />
                            {rg.label} {partShown[k]}{k < regionParts.length - 1 ? ' ·' : ''}
                          </span>
                        )).flatMap((el, k) => (k === 0 ? [el] : [' ', el]))}
                      </p>
                    )}
                  </>
                )}
                {cause(s)}
                {folds(s)}
              </li>
            );
          })}
          </ul>

          {!sv && regionKey}
          {turnoutFooter}
        </>
      )}
    </div>
  );
};

export default QVFlow;
