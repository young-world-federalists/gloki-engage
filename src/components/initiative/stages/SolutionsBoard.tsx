import React, { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ThumbsUp, Microscope, GitMerge, ChevronDown, ChevronUp, Plus } from 'lucide-react';

import { useFlowContract } from '../../collaboration/flows/shared/useFlowContract';
import { useContractSync } from '../../collaboration/flows/shared/useContractSync';
import { isDemoDataMode } from '../../../services/dataMode';
import * as api from '../../collaboration/flows/voting/approvalApi';
import type { ImpactAssessment } from '../../collaboration/flows/voting/approvalApi';
import type { Comment, CommentVote } from '../../collaboration/flows/discussion/discussionApi';
import { useIssueMoverDetail } from '../../../hooks/useIssueMovers';
import { useIssueSnapshot } from '../../../hooks/useIssueSnapshot';
import { useHeldBack } from '../../../hooks/useHeldBack';
import { useDraft } from '../../../hooks/useDraft';
import { clearDraft, readDraft } from '../../../services/drafts';
import { usePersonNames } from '../../../hooks/usePersonNames';
import { useAppSelector, useAppDispatch } from '../../../store/hooks';
import { fetchCommunityMembers } from '../../../store/slices/communitiesSlice';
import { useCommunityTrust } from '../../../hooks/useCommunityTrust';
import { useOrganization } from '../../../hooks/useOrganization';
import { rankWriters, eligibleAssessors } from '../../../utils/writerRank';
import { Button, ContextCard, UserIdentity, Modal, SourceLinks, SourcesInput } from '../../shared';
import NewItemsPill from '../../shared/NewItemsPill';
import StageGate from '../../community/StageGate';
import { checkSources, type SourceLink } from '../../../utils/sources';
import type { CauseRank } from '../../../utils/causes';
import { useI18n } from '../../../i18n';
import { voteRules } from '../../../services/pathway/decisions';
import { ruleBallot, legacyBallot, type Backings } from '../../../services/pathway/ballotRule';
import { votePlanFor } from '../../../services/pathway/plan';
import { isShortIssue } from '../../../services/pathway/shortPath';
import { plainSigns, solutionAnswer, solutionCount } from '../../../services/pathway/solutionFields';
import { isPosted, keptWords } from '../../../services/pathway/solutionDraft';
import { BOX, msgText } from '../../../services/pathway/progressMessages';
import { pageStatus } from '../../../services/liveSync';
import { useJoinPath } from '../nowNext/join';
import type { Step } from '../../../types/pathway';
import SolutionAuthorPanel from './SolutionAuthorPanel';
import TopCausesPanel from '../TopCausesPanel';
import CauseLine from '../CauseLine';
import AddSolutionForm, { type NewSolution, type SolutionDraft } from '../AddSolutionForm';
import ImpactAssessmentForm from '../ImpactAssessmentForm';
import ImpactAssessmentCard from '../ImpactAssessmentCard';
import type { TrustState } from '../../../services/trustModel';
import styles from './SolutionsBoard.module.scss';
import { errorText, reportError } from '../../../services/errorText';
import { failureText, settleWrite, writeOutcome } from '../../../services/lostAnswer';
import { useFailure } from '../../../hooks/useFailure';
import { useLoadWhenReady } from '../../../hooks/useLoadWhenReady';

interface SolutionsBoardProps {
  /** The issue. */
  initiativeId: string;
  communityId: string;
  /** Unused since the "backed" and "reviewed" bars went (they gated nothing); still accepted from ProposalsStage. */
  communityMemberCount?: number;
  /** The community's name, for "To take part, join {community}.". */
  communityName?: string;
  /** The step the page shows. Left out: the issue's step as read now. From the Vote on the board is read-only. */
  stage?: Step;
  /**
   * Shown on the writer's own solution while it is not on the ballot yet (only with the backing
   * rule): W1-B's `<ShareMessageButton kind="askBackers" … />` ("Ask someone to back it").
   */
  askBackers?: ReactNode;
  /** Raise it to open the add form from elsewhere on the page (the box's "Add a solution"). */
  openAdd?: number;
  /** After each of the reader's own writes that went through (a demo page reads its issue again). */
  onWrote?: () => void;
  /**
   * The issue page's answer on membership, as the box takes it: false is a reader who has not
   * joined (a reader whose node does not hold the community cannot read its member list), null
   * while the page reads it. Left out, the board's own read of the list decides.
   */
  member?: boolean | null;
  /** The reader's node holds the community: where "Join" goes (`joinPath`). Default true. */
  holdsCommunity?: boolean;
}

interface ExpertReview { expert: string; metrics: string[]; note?: string; assessment?: string; credentials?: string; sources?: SourceLink[]; timestamp: number }
interface MergeSuggestion { target: string; suggester: string; timestamp: number; decision?: 'accepted' | 'declined' }
interface Proposal {
  id: string;
  text: string;
  author: string;
  timestamp: number | string;
  coAuthors?: string[];
  commitments?: string[];
  metrics?: string[];        // the writer's own signs, and where the count stood (read them with `solutionCount`)
  sources?: SourceLink[];
  expertReviewRequests?: string[];
  expertReviews?: ExpertReview[];
  mergeSuggestions?: MergeSuggestion[];
  mergedInto?: string | null;
  /** What it answers, set once when it was added: a cause's id, `other:` and a reason, or '' (read it with `solutionAnswer`). */
  causeId?: string;
}

/** The add form's draft, kept in the tab as `gloki.draft.{issueId}.solution`. */
const SOLUTION_DRAFT_FORM = 'solution';
const EMPTY_SOLUTION_DRAFT: SolutionDraft = {
  causeId: '', text: '', steps: ['', '', ''], signs: ['', ''], sources: [{ url: '' }], otherReason: '', count: '', now: '',
};

const CLOSED_STEPS: readonly Step[] = ['vote', 'mandate'];
const isClosedStep = (s: Step | null | undefined): boolean => !!s && CLOSED_STEPS.includes(s);
const same = (a: string, b: string | null | undefined): boolean => !!b && a.toLowerCase() === b.toLowerCase();
const timeOf = (t: number | string): number => {
  const ms = new Date(t).getTime();
  return Number.isFinite(ms) ? ms : 0;
};
const quoteMax = (text: string, max = 120): string => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Where a combined solution now lives: the last solution of its chain, or null (combined into itself, a loop or one that is gone). */
function finalTarget(p: Proposal, byId: Readonly<Record<string, Proposal>>): string | null {
  let at = p;
  const seen = new Set([p.id]);
  while (at.mergedInto) {
    const next = byId[at.mergedInto];
    if (!next || seen.has(next.id)) return null;
    seen.add(next.id);
    at = next;
  }
  return at.id === p.id ? null : at.id;
}

/** What the board says about the ballot. */
type BallotView =
  /** Before the vote, by the rules a vote started now gets. `on` is null until the member list is read. */
  | { kind: 'rule'; needsBacker: boolean; on: Set<string> | null }
  /** A vote started with a plan: its frozen ballot. */
  | { kind: 'plan'; on: Set<string> }
  /** A vote started before plans (today's ballot): reviewed solutions only when any has a review. */
  | { kind: 'legacy'; on: Set<string>; reviewed: boolean }
  /** Not known (the issue's plan is not read yet, or cannot be read). */
  | { kind: 'unknown' };

/**
 * The folded "Details" of one solution: who does what, how we will know it
 * worked, sources, the effects checks with the rule on who may check, and any
 * review written before reviews left real pages (read-only, "Review by {name}").
 * Inline expand (button with aria-expanded), its own open state.
 */
const SolutionDetails: React.FC<{
  commitments: string[];
  signs: string[];
  /** Where the count stood when the solution was added; '' when its writer did not say (older solutions). */
  now: string;
  sources: SourceLink[];
  reviews: ExpertReview[];
  assessments: ImpactAssessment[];
  name: (key: string) => string;
  profiles: Record<string, { country?: string } | undefined>;
  trustOf: (key: string) => TrustState;
  real: boolean;
}> = ({ commitments, signs, now, sources, reviews, assessments, name, profiles, trustOf, real }) => {
  const { t, tn } = useI18n();
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div className={styles.details}>
      <button
        type="button"
        className={styles.detailsToggle}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
        {t('pathway.solutions.details', 'Details')}
      </button>
      {open && (
        <div id={panelId} className={styles.detailsPanel}>
          {commitments.length > 0 && (
            <div className={styles.detailBlock}>
              <p className={styles.detailHead}>{t('pathway.solutions.whoDoesWhat', 'Who does what')}</p>
              <ul className={styles.detailList}>{commitments.map((c, i) => <li key={i}>{c}</li>)}</ul>
            </div>
          )}
          {(signs.length > 0 || !!now) && (
            <div className={styles.detailBlock}>
              <p className={styles.detailHead}>
                {now ? t('council.s.countHeading', 'What we will count') : t('pathway.solutions.howWeKnow', 'How we will know it worked')}
              </p>
              <ul className={styles.detailList}>
                {signs.map((m, i) => <li key={i}>{m}</li>)}
                {!!now && <li>{t('council.s.whenAdded', 'When it was added: {now}', { now })}</li>}
              </ul>
            </div>
          )}
          {sources.length > 0 && (
            <div className={styles.detailBlock}>
              <p className={styles.detailHead}>{t('pathway.solutions.sources', 'Sources')}</p>
              <SourceLinks sources={sources} />
            </div>
          )}
          <div className={styles.detailBlock}>
            <p className={styles.detailHead}>
              {assessments.length > 0
                ? tn('pathway.solutions.effectsChecked', assessments.length, {
                    one: 'Effects checked by 1 person',
                    other: 'Effects checked by {n} people',
                  })
                : t('pathway.solutions.effectsNone', 'Nobody has checked its effects yet.')}
            </p>
            <p className={styles.note}>
              {t('pathway.solutions.effectsRule', "Up to 3 members can check each solution's effects. The app offers it first to members whose causes got the most agreement.")}
            </p>
            {assessments.map((a, i) => (
              <ImpactAssessmentCard key={a.author} assessment={a} index={i + 1} trustState={trustOf(a.author)} />
            ))}
          </div>
          {reviews.length > 0 && (
            <div className={styles.detailBlock}>
              {!real && <p className={styles.detailHead}>{t('mechanisms.approval.expertReviewHeading', 'Expert review')}</p>}
              {reviews.map((r) => (
                <div key={r.expert} className={styles.review}>
                  {real
                    ? <p className={styles.detailHead}>{t('pathway.solutions.reviewBy', 'Review by {name}', { name: name(r.expert) })}</p>
                    : (
                      <p className={styles.reviewByline}>
                        <UserIdentity name={name(r.expert)} countryCode={profiles[r.expert]?.country} trustState={trustOf(r.expert)} size="sm" />
                        {r.credentials && <span className={styles.meta}>{r.credentials}</span>}
                      </p>
                    )}
                  {r.assessment && <p className={styles.reviewText}>{r.assessment}</p>}
                  {r.metrics.length > 0 && (
                    <ul className={styles.detailList}>{r.metrics.map((m, i) => <li key={i}>{m}</li>)}</ul>
                  )}
                  {(r.sources?.length ?? 0) > 0 && <SourceLinks sources={r.sources!} />}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/** What the reader was writing when the step closed: to read and copy, as the Causes section shows a kept cause. */
const KeptText: React.FC<{ text: string; onDiscard: () => void }> = ({ text, onDiscard }) => {
  const { t } = useI18n();
  return (
    <div className={styles.kept}>
      <p className={styles.note}>{t('pathway.causes.keptText', 'Your text is kept on this page: copy it if you want it.')}</p>
      <textarea
        className={styles.input}
        readOnly
        rows={Math.min(8, Math.max(3, text.split('\n').length))}
        value={text}
        aria-label={t('pathway.causes.keptLabel', 'What you were writing')}
      />
      <button type="button" className={styles.textBtn} onClick={onDiscard}>{t('pathway.live.discard', 'Discard')}</button>
    </div>
  );
};

/** The kept answers of "Check its effects" for one solution (ImpactAssessmentForm's draft), one per paragraph; '' when none. */
const keptEffects = (issueId: string, proposalId: string): string => {
  const kept = readDraft<Partial<Omit<ImpactAssessment, 'author' | 'timestamp' | 'proposalId'>>>(issueId, `effects.${proposalId}`);
  if (!kept) return '';
  return [kept.target, kept.mechanism, kept.broaderEffects, kept.risks, kept.opportunityCosts, kept.timeHorizon]
    .map((a) => a?.trim()).filter(Boolean).join('\n\n');
};

/**
 * The Solutions step (PLAN.md 5.2 W1-D, O3 3.6). What goes on the ballot is
 * said once at the top and on each solution; backing keeps the thumbs-up;
 * "Check its effects" is offered to those the writer ranking allows; a solution
 * combined into another folds under it. Others' new solutions wait behind a
 * pill; yours show at once and take the focus. "Loading" only on the first
 * read. From the Vote on, the board is read-only; non-members of an open
 * community read it with a line on how to join. Expert review and members'
 * merge suggestions are demo only.
 */
const SolutionsBoard: React.FC<SolutionsBoardProps> = ({
  initiativeId, communityId, communityName, stage, askBackers, openAdd, onWrote, member, holdsCommunity = true,
}) => {
  const { t, tn } = useI18n();
  // Real pages ask for no expert and suggest no merge: an "expert" is a title anyone can give
  // themselves, and a members' merge suggestion changed nothing. Demo keeps both.
  const real = !isDemoDataMode();
  const fail = useFailure();
  const dispatch = useAppDispatch();
  const uid = useId();
  const { contractId, isReady, isDeploying, hasError, errorMessage, statusMessage, retry } = useFlowContract(
    `${initiativeId}_proposals`,
    'approval_voting',
    'approval_contract.py',
    '',
    initiativeId,
    'proposalsContractId',
  );
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const snap = useIssueSnapshot(initiativeId);
  // From the page's own snapshot: the short pathway's form and rules, for an issue that carries a timetable.
  const short = snap.propertiesKnown && isShortIssue(snap.properties);

  const [proposals, setProposals] = useState<Record<string, Proposal>>({});
  const [backings, setBackings] = useState<Backings>({});
  const [assessments, setAssessments] = useState<ImpactAssessment[]>([]);
  // "Loading" shows only until the first read lands. A later read (another member's write)
  // never swaps the board out: that closed the add form under someone typing and moved their page.
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [firstFailed, setFirstFailed] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // ─── The step, and who may write here ──────────────────────────────────────
  const snapReady = snap.loadState === 'ready';
  const liveStage = snapReady ? snap.liveStage : null;
  const shownStage: Step | null = stage ?? liveStage;
  // Closed when the page shows Vote or later, or the issue has moved there while it was open.
  const closed = isClosedStep(shownStage) || isClosedStep(liveStage);

  const communityMembers = useAppSelector((s) => s.communities.communityMembers);
  useEffect(() => {
    if (!serverUrl || !publicKey || !communityId) return;
    if (!communityMembers[communityId]) {
      dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
    }
  }, [serverUrl, publicKey, communityId, communityMembers, dispatch]);
  const membersLoaded = Array.isArray(communityMembers[communityId]);
  const members = useMemo(
    () => (Array.isArray(communityMembers[communityId]) ? communityMembers[communityId] : []),
    [communityMembers, communityId],
  );
  const trust = useCommunityTrust(communityId);
  const { trustOf } = trust;
  const { isOrganization } = useOrganization();
  const joinTo = useJoinPath(communityId, holdsCommunity);
  // The page's answer first, as the box takes it: a reader it says has not joined (whose own read
  // of the member list fails, which says nothing) gets the join note and no controls, unless the
  // step is open to anyone. Nothing is offered to them before the rules are read.
  const notJoined = member === false;
  const outsider = notJoined && trust.isReady && trust.ruleFor('proposals') !== 'anyone';
  // Until the rules and the member list are read, the controls show (members are the usual reader).
  const known = outsider || (trust.isReady && membersLoaded && !!publicKey && trust.trustKnown(publicKey));
  const isMember = !notJoined && !!publicKey && trust.isMember(publicKey);
  const waiting = notJoined && !trust.isReady;
  const mayTakePart = !isOrganization && !outsider && !waiting && (!known || trust.canCurrentUserParticipate('proposals'));
  const canAct = !!publicKey && mayTakePart && !closed;
  // Shown (disabled) when the step has closed; never shown to someone who could not take part.
  const showWrites = !!publicKey && mayTakePart;

  // ─── Causes, from the Main causes panel (no second read) ───────────────────
  const [causes, setCauses] = useState<CauseRank[]>([]);
  const handleCauses = useCallback((ranks: CauseRank[]) => setCauses(ranks), []);
  const [discussionComments, setDiscussionComments] = useState<Comment[]>([]);
  const [discussionVotes, setDiscussionVotes] = useState<CommentVote[]>([]);
  // False until the panel has answered (with empty lists too, when there is nothing or the read
  // failed): the writer ranking and the cause picker wait for it.
  const [discussionReady, setDiscussionReady] = useState(false);
  // The causes could not be read. A short issue says so and waits, because what a solution
  // answers can never be changed; an older issue goes on as if there were none. When "Try again"
  // fails too (a discussion too long for the node to answer), the writer may go on and say it.
  const [causesFailed, setCausesFailed] = useState(false);
  const [causesRetry, setCausesRetry] = useState(0);
  const [retryingCauses, setRetryingCauses] = useState(false);
  const retryAsked = useRef(false);
  const [causesFailedAgain, setCausesFailedAgain] = useState(false);
  const handleDiscussionData = useCallback((d: { comments: Comment[]; votes: CommentVote[]; failed?: true }) => {
    setCausesFailed(d.failed === true);
    setCausesFailedAgain(d.failed === true && retryAsked.current);
    setRetryingCauses(false);
    setDiscussionComments(d.comments);
    setDiscussionVotes(d.votes);
    setDiscussionReady(true);
  }, []);

  // ─── Reads ──────────────────────────────────────────────────────────────────
  // Two reads can overlap on a slow line: an answer older than the one shown is left out.
  const readsAsked = useRef(0);
  const readShown = useRef(0);
  const fetchData = useCallback(async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    const asked = ++readsAsked.current;
    try {
      const [p, b, impact] = await Promise.all([
        api.getProposals(serverUrl, publicKey, contractId),
        api.getApprovals(serverUrl, publicKey, contractId),
        api.getImpactAssessments(serverUrl, publicKey, contractId).catch(() => []),
      ]);
      if (asked < readShown.current) return;
      readShown.current = asked;
      setProposals(p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, Proposal>) : {});
      setBackings(b && typeof b === 'object' && !Array.isArray(b) ? (b as Backings) : {});
      setAssessments(impact || []);
      setLoadedOnce(true);
      setFirstFailed(false);
    } catch (err) {
      reportError('SolutionsBoard', err);
      // A later read that fails keeps what is shown.
      setFirstFailed(true);
    }
  }, [contractId, publicKey, serverUrl]);

  useLoadWhenReady(fetchData, isReady);
  // Others' writes, and a catch-up after events may have been lost (and the issue page's
  // 60 s re-read for a reader whose node holds nothing). Demo writes send no events, so
  // each write below reads again itself in demo.
  useContractSync(contractId, fetchData, { catchUp: true });

  // ─── The list ───────────────────────────────────────────────────────────────
  const proposalList = useMemo(
    () => Object.values(proposals).sort((a, b) => timeOf(a.timestamp) - timeOf(b.timestamp)),
    [proposals],
  );
  const backersOf = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const [backer, backed] of Object.entries(backings)) {
      for (const [id, yes] of Object.entries(backed ?? {})) if (yes === true) (out[id] ??= []).push(backer);
    }
    return out;
  }, [backings]);
  const iBack = (id: string): boolean => !!publicKey && (backersOf[id] ?? []).some((k) => same(k, publicKey));
  const isMine = useCallback((p: Proposal) => !!publicKey && same(p.author, publicKey), [publicKey]);

  // A solution combined into another folds under it; one combined into itself, into one that
  // is gone, or in a loop, stays in the list as withdrawn.
  const { folded, withdrawn, topLevel } = useMemo(() => {
    const foldedBy = new Map<string, Proposal[]>();
    const gone = new Set<string>();
    for (const p of proposalList) {
      if (!p.mergedInto) continue;
      const target = finalTarget(p, proposals);
      if (target) foldedBy.set(target, [...(foldedBy.get(target) ?? []), p]);
      else gone.add(p.id);
    }
    return { folded: foldedBy, withdrawn: gone, topLevel: proposalList.filter((p) => !p.mergedInto || gone.has(p.id)) };
  }, [proposalList, proposals]);
  const live = topLevel.filter((p) => !withdrawn.has(p.id));

  const held = useHeldBack(topLevel, (p) => p.id, isMine, loadedOnce);
  const cardRefs = useRef(new Map<string, HTMLLIElement>());
  const focusCard = useCallback((id: string | null) => {
    if (!id) return;
    // After the list has rendered the item.
    requestAnimationFrame(() => {
      const el = cardRefs.current.get(id);
      if (!el) return;
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      el.focus({ preventScroll: true });
    });
  }, []);

  // ─── What goes on the ballot ───────────────────────────────────────────────
  const ballot: BallotView = useMemo(() => {
    if (!closed) {
      const rules = voteRules();
      if (!rules.needsBacker) return { kind: 'rule', needsBacker: false, on: null };
      if (!membersLoaded) return { kind: 'rule', needsBacker: true, on: null };
      const result = ruleBallot({ solutions: proposalList, backings, members }, rules);
      return { kind: 'rule', needsBacker: true, on: new Set(result.ballot) };
    }
    if (!snapReady) return { kind: 'unknown' };
    const plan = votePlanFor(snap.properties, snap.liveStage);
    if (plan.kind === 'plan') return { kind: 'plan', on: new Set(plan.plan.ballot) };
    if (plan.kind === 'unreadable') return { kind: 'unknown' };
    // A vote started before plans: today's ballot (an open one; a secret one fixed its own).
    const legacy = legacyBallot({ voteSolutions: proposals, boardSolutions: proposals });
    return { kind: 'legacy', on: new Set(legacy.ballot), reviewed: legacy.ballot.length < legacy.all.length };
  }, [closed, membersLoaded, proposalList, backings, members, snapReady, snap.properties, snap.liveStage, proposals]);
  // How many go on (or went on) the ballot: said only with the backing rule, or for a planned vote.
  const onSet = ballot.kind === 'plan' ? ballot.on : ballot.kind === 'rule' && ballot.needsBacker ? ballot.on : null;
  const onBallotCount = onSet ? onSet.size : null;

  // ─── Names ──────────────────────────────────────────────────────────────────
  const nameIds = useMemo(
    () => [
      ...proposalList.flatMap((p) => [p.author, ...(p.expertReviews ?? []).map((r) => r.expert), ...(p.mergeSuggestions ?? []).map((m) => m.suggester)]),
      ...(real ? [] : proposalList.flatMap((p) => p.expertReviewRequests ?? [])),
    ],
    [proposalList, real],
  );
  const personName = usePersonNames(nameIds, communityId);
  const name = useCallback((key: string) => personName(key), [personName]);

  // ─── Adding a solution ──────────────────────────────────────────────────────
  const draft = useDraft<SolutionDraft>(initiativeId, SOLUTION_DRAFT_FORM, EMPTY_SOLUTION_DRAFT);
  const [addOpen, setAddOpen] = useState(false);
  const [addWanted, setAddWanted] = useState(false);
  const [added, setAdded] = useState(false);
  // The ids there were when the reader added one: their new solution is the one that is not.
  const awaitingMine = useRef<Set<string> | null>(null);
  const closeAdd = useCallback(() => setAddOpen(false), []);
  // The form needs the causes (its picker) and the issue's properties (which form it is).
  const canOpenAdd = canAct && discussionReady && snap.propertiesKnown && !(short && causesFailed);
  // Without the causes only when the person asks for it: the form never opens by itself like that.
  const canGoOn = canAct && snap.propertiesKnown && short && causesFailed && causesFailedAgain;
  const handleOpenAdd = useCallback(() => {
    if (!canOpenAdd && !canGoOn) return;
    setAddWanted(false);
    setAdded(false);
    setAddOpen(true);
  }, [canOpenAdd, canGoOn]);
  // The box's "Add a solution": a new `openAdd` opens the form, now or as soon as it can (state
  // set while rendering, as React allows for a prop that changed).
  const [openAddSeen, setOpenAddSeen] = useState(openAdd);
  if (openAdd !== openAddSeen) {
    setOpenAddSeen(openAdd);
    if (openAdd !== undefined && canGoOn) {
      setAddWanted(false);
      setAdded(false);
      setAddOpen(true);
    } else if (openAdd !== undefined && canAct) setAddWanted(true);
  }
  if (addWanted && (!canAct || canOpenAdd)) {
    setAddWanted(false);
    if (canOpenAdd) {
      setAdded(false);
      setAddOpen(true);
    }
  }
  const addButton = useRef<HTMLButtonElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);
  // The issue was read, but not its properties: which form it needs is not known, and nothing
  // else may read them again for a long while.
  const issueFailed = snapReady && !snap.propertiesKnown;
  const [retryingIssue, setRetryingIssue] = useState(false);
  const showFailed = canAct && (issueFailed || (short && causesFailed));
  // The box asked for the form and something it needs did not load: "Try again" is what the person
  // can do. Again on each press of the box (`openAdd`), and once the board itself is on screen.
  useEffect(() => {
    if (addWanted && showFailed && loadedOnce) retryButton.current?.focus();
  }, [addWanted, showFailed, loadedOnce, openAdd]);
  // "Try again" goes away once that is read. A keyboard's place moves to the add button,
  // after the form when that opened.
  const retried = useRef(false);
  useEffect(() => {
    if (!retried.current || !canOpenAdd || addOpen) return;
    retried.current = false;
    if (!document.activeElement || document.activeElement === document.body) addButton.current?.focus();
  }, [canOpenAdd, addOpen]);
  const handleRetry = () => {
    retried.current = true;
    if (issueFailed) {
      setRetryingIssue(true);
      void snap.refresh().finally(() => setRetryingIssue(false));
    }
    if (causesFailed) {
      retryAsked.current = true;
      setRetryingCauses(true);
      setCausesRetry((n) => n + 1);
    }
  };

  // The solution being sent, until its text changes: the ids there were at the first press, and the
  // error of a press whose answer was lost. A solution can never be deleted, so none is sent twice.
  const sending = useRef<{ text: string; before: Set<string>; lost: unknown } | null>(null);
  const handleAdd = async (s: NewSolution): Promise<string | null> => {
    if (!serverUrl || !publicKey || !contractId) throw new Error('Not signed in');
    if (sending.current?.text !== s.text) sending.current = { text: s.text, before: new Set(Object.keys(proposals)), lost: null };
    const now = sending.current;
    const look = async () => {
      const read: unknown = await api.getProposals(serverUrl, publicKey, contractId);
      if (!read || typeof read !== 'object') throw new Error('The solutions could not be read');
      return Object.values(read as Record<string, Proposal>).find((p) => isMine(p) && p.text === s.text && !now.before.has(p.id));
    };
    awaitingMine.current = now.before;
    try {
      // After a lost answer it may have arrived since: look first, and send only when it is not there.
      const earlier = now.lost ? await settleWrite(now.lost, look, { pausesMs: [] }) : null;
      if (earlier?.state === 'unknown') {
        awaitingMine.current = null;
        return failureText(earlier, now.lost, t);
      }
      if (earlier?.state !== 'saved') {
        await api.addProposal(serverUrl, publicKey, contractId, s.text, [], s.commitments, s.sources, s.metrics, s.causeId);
      }
    } catch (err) {
      awaitingMine.current = null;
      const lost = writeOutcome(err) === 'maybeWritten';
      // A certain "no" speaks of this press alone: an earlier one may still have been saved.
      if (!lost) throw err;
      now.lost = err;
      reportError('SolutionsBoard', err);
      const settled = await settleWrite(err, look);
      if (settled.state !== 'saved') return failureText(settled, err, t);
      awaitingMine.current = now.before;
    }
    sending.current = null;
    setAdded(true);
    pageStatus.say(t('pathway.solutions.added', 'Your solution is added. Ask people to back it.'));
    // Read at once: the event may not reach a reader whose node did not hold the issue before.
    void fetchData();
    onWrote?.();
    return null;
  };
  // A kept draft that stands on the board already (the page was closed, or the answer lost, right after it
  // was sent) goes: one press would add it again. Never while the sheet is open.
  const { value: kept, clear: forgetKept } = draft;
  useEffect(() => {
    if (!loadedOnce || addOpen) return;
    if (proposalList.some((p) => isMine(p) && isPosted(kept, p))) forgetKept();
  }, [loadedOnce, addOpen, proposalList, isMine, kept, forgetKept]);
  // When the reader's new solution arrives, move to it.
  useEffect(() => {
    const before = awaitingMine.current;
    if (!before) return;
    const mine = proposalList.find((p) => !before.has(p.id) && isMine(p));
    if (!mine) return;
    awaitingMine.current = null;
    focusCard(finalTarget(mine, proposals) ?? mine.id);
  }, [proposalList, proposals, isMine, focusCard]);

  // ─── Backing ────────────────────────────────────────────────────────────────
  const handleToggleBacking = async (proposalId: string) => {
    if (!serverUrl || !publicKey || !contractId || !canAct) return;
    setTogglingId(proposalId);
    // At once on screen; put back if the write fails.
    const backed = iBack(proposalId);
    const readBefore = readShown.current;
    const show = (yes: boolean) => setBackings((b) => {
      const mineKey = Object.keys(b).find((k) => same(k, publicKey)) ?? publicKey;
      return { ...b, [mineKey]: { ...(b[mineKey] ?? {}), [proposalId]: yes } };
    });
    show(!backed);
    try {
      if (backed) await api.withdrawApproval(serverUrl, publicKey, contractId, proposalId);
      else await api.approve(serverUrl, publicKey, contractId, proposalId);
      if (isDemoDataMode()) await fetchData();
      onWrote?.();
    } catch (err) {
      // This one alone: other backings may have arrived meanwhile. A read since then has it right already.
      if (readShown.current === readBefore) show(backed);
      fail('SolutionsBoard', err, 'mechanisms.approval.failed', 'We could not confirm that this was saved. {detail}');
    } finally {
      setTogglingId(null);
    }
  };

  // ─── An old merge suggestion, answered by the writer (only during Solutions) ─
  const [decidingMerge, setDecidingMerge] = useState<string | null>(null);
  const answerable = shownStage === 'proposals' && !closed && canAct;
  const handleDecideMerge = async (sourceId: string, targetId: string, decision: 'accepted' | 'declined') => {
    if (!serverUrl || !publicKey || !contractId || !answerable) return;
    setDecidingMerge(targetId);
    try {
      await api.decideMergeSuggestion(serverUrl, publicKey, contractId, sourceId, targetId, decision);
      if (isDemoDataMode()) await fetchData();
      onWrote?.();
    } catch (err) {
      fail('SolutionsBoard', err, 'mechanisms.approval.failed', 'We could not confirm that this was saved. {detail}');
    } finally {
      setDecidingMerge(null);
    }
  };

  // ─── Check its effects (the impact assessment) ─────────────────────────────
  const verifiedKeys = useMemo(() => members.filter((pk) => trustOf(pk) === 'verified'), [members, trustOf]);
  // The writer ranking is trustworthy only once the causes and the member list are both in.
  const eligibilityReady = discussionReady && membersLoaded;
  const approvalCounts = useMemo(
    () => Object.fromEntries(Object.entries(backersOf).map(([id, who]) => [id, who.length])),
    [backersOf],
  );
  const writers = useMemo(
    () => rankWriters(discussionComments, discussionVotes, proposalList, approvalCounts),
    [discussionComments, discussionVotes, proposalList, approvalCounts],
  );
  // Kept answers are read from the tab as the board renders: discarding them renders it again.
  const [, setEffectsGone] = useState(0);
  const [assessFor, setAssessFor] = useState<string | null>(null);
  const [assessSubmitting, setAssessSubmitting] = useState(false);
  const [assessError, setAssessError] = useState<string | null>(null);
  const handleCloseAssess = () => {
    setAssessFor(null);
    setAssessError(null);
  };
  const handleSubmitAssess = async (values: Omit<ImpactAssessment, 'author' | 'timestamp' | 'proposalId'>): Promise<boolean> => {
    if (!serverUrl || !publicKey || !contractId || !assessFor) return false;
    setAssessSubmitting(true);
    setAssessError(null);
    try {
      await api.addImpactAssessment(serverUrl, publicKey, contractId, { proposalId: assessFor, ...values });
      await fetchData();
      return true;
    } catch (err) {
      // The contract's "already three" or "one each": the sheet stays open with the answers.
      reportError('SolutionsBoard', err);
      setAssessError(t('mechanisms.approval.failed', 'We could not confirm that this was saved. {detail}', { detail: errorText(err, t) }));
      return false;
    } finally {
      setAssessSubmitting(false);
    }
  };

  // ─── Demo only: expert review and members' merge suggestions ───────────────
  const { roles } = useIssueMoverDetail(initiativeId);
  const isExpert = Boolean(publicKey && roles?.experts.includes(publicKey));
  const [mergeSource, setMergeSource] = useState<string | null>(null);
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [reviewFor, setReviewFor] = useState<string | null>(null);
  const [reviewMetrics, setReviewMetrics] = useState<string[]>(['', '']);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewAssessment, setReviewAssessment] = useState('');
  const [reviewCredentials, setReviewCredentials] = useState('');
  const [reviewSources, setReviewSources] = useState<SourceLink[]>([{ url: '' }]);
  // Presses of the button with a wrong source: `SourcesInput` says so at the row.
  const [reviewSourceTry, setReviewSourceTry] = useState(0);
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const canSubmitReview = reviewMetrics.some((m) => m.trim().length > 0);
  const resetReview = () => {
    setReviewFor(null); setReviewMetrics(['', '']); setReviewNote('');
    setReviewAssessment(''); setReviewCredentials(''); setReviewSources([{ url: '' }]);
  };
  const handleAddReview = async () => {
    if (real || !serverUrl || !publicKey || !contractId || !reviewFor || !canSubmitReview) return;
    const links = checkSources(reviewSources);
    if (links.bad.length > 0) {
      setReviewSourceTry((n) => n + 1);
      return;
    }
    setReviewSubmitting(true);
    try {
      const metrics = reviewMetrics.map((m) => m.trim()).filter(Boolean);
      await api.addExpertReview(
        serverUrl, publicKey, contractId, reviewFor, metrics,
        reviewNote.trim() || undefined, reviewAssessment.trim() || undefined, links.sources, reviewCredentials.trim() || undefined,
      );
      resetReview();
      await fetchData();
    } catch (err) {
      fail('SolutionsBoard', err, 'mechanisms.approval.failed', 'We could not confirm that this was saved. {detail}');
    } finally {
      setReviewSubmitting(false);
    }
  };
  const handleRequestReview = async (proposalId: string) => {
    if (real || !serverUrl || !publicKey || !contractId) return;
    setRequestingId(proposalId);
    try {
      await api.requestExpertReview(serverUrl, publicKey, contractId, proposalId);
      await fetchData();
    } catch (err) {
      fail('SolutionsBoard', err, 'mechanisms.approval.failed', 'We could not confirm that this was saved. {detail}');
    } finally {
      setRequestingId(null);
    }
  };
  const handlePickMergeTarget = async (targetId: string) => {
    if (real || !serverUrl || !publicKey || !contractId || !mergeSource || targetId === mergeSource) return;
    try {
      await api.suggestProposalMerge(serverUrl, publicKey, contractId, mergeSource, targetId);
      setMergeSource(null);
      await fetchData();
    } catch (err) {
      fail('SolutionsBoard', err, 'mechanisms.approval.failed', 'We could not confirm that this was saved. {detail}');
      setMergeSource(null);
    }
  };

  // ─── First load ─────────────────────────────────────────────────────────────
  if (hasError) return (
    <div className={styles.state}>
      <p className={styles.note}>{errorMessage || t('mechanisms.approval.setupError', 'Failed to set up solutions.')}</p>
      <Button variant="secondary" size="sm" onClick={retry}>{t('common.retry', 'Try again')}</Button>
    </div>
  );
  if (isDeploying || !isReady) return (
    <div className={styles.state}><p className={styles.note}>{statusMessage || t('mechanisms.approval.settingUp', 'Setting up solutions…')}</p></div>
  );
  if (!loadedOnce && firstFailed) return (
    <div className={styles.state}>
      <p className={styles.note}>{t('pathway.solutions.loadFailed', 'The solutions did not load. Check your connection and try again.')}</p>
      <Button variant="secondary" size="sm" onClick={() => { void fetchData(); }}>{t('common.retry', 'Try again')}</Button>
    </div>
  );
  if (!loadedOnce) return (
    <div className={styles.loading} aria-busy="true">
      <span className={styles.srOnly}>{t('pathway.solutions.loading', 'Loading the solutions…')}</span>
      <div className={styles.shape} aria-hidden="true" />
      <div className={styles.shape} aria-hidden="true" />
      <div className={styles.shape} aria-hidden="true" />
    </div>
  );

  // ─── The board ──────────────────────────────────────────────────────────────
  const community = communityName || t('pathway.solutions.thisCommunity', 'this community');
  const ruleNeedsBacker = ballot.kind === 'rule' && ballot.needsBacker;
  const countLine = (
    <p className={styles.note}>
      {tn('pathway.solutions.count', live.length, { one: '{n} solution', other: '{n} solutions' })}
      {onBallotCount !== null && (
        <>
          <span aria-hidden="true"> · </span>
          {ballot.kind === 'rule'
            ? tn('pathway.solutions.willBeOnBallot', onBallotCount, { one: '{n} will be on the ballot', other: '{n} will be on the ballot' })
            : tn('pathway.solutions.wereOnBallot', onBallotCount, { one: '{n} was on the ballot', other: '{n} were on the ballot' })}
        </>
      )}
    </p>
  );

  /** "On the ballot" or why not, for one solution; null when the board says nothing per solution. */
  const ballotStatus = (p: Proposal, mine: boolean): { on: boolean; text: string } | null => {
    if (ballot.kind === 'rule' && ballot.needsBacker && ballot.on) {
      return ballot.on.has(p.id)
        ? { on: true, text: t('pathway.solutions.onBallot', 'On the ballot') }
        : {
            on: false,
            text: mine
              ? t('council.s.yoursNeedsBacker', 'Yours. It needs one more backer.')
              : t('pathway.solutions.notOnBallotYet', 'Not on the ballot yet: needs one backer other than its writer'),
          };
    }
    if (ballot.kind === 'plan') {
      return ballot.on.has(p.id)
        ? { on: true, text: t('pathway.solutions.onBallot', 'On the ballot') }
        : { on: false, text: t('pathway.solutions.notOnBallot', 'Not on the ballot') };
    }
    return null;
  };

  const backersLine = (p: Proposal): string => {
    const count = (backersOf[p.id] ?? []).length;
    if (count === 0) return t('pathway.solutions.noBackers', 'No backers yet');
    if (iBack(p.id)) {
      return count === 1
        ? t('pathway.solutions.backedByYou', 'Backed by you')
        : tn('pathway.solutions.backedByYouAnd', count - 1, { one: 'Backed by you and 1 other', other: 'Backed by you and {n} others' });
    }
    return tn('pathway.solutions.backedBy', count, { one: 'Backed by 1 person', other: 'Backed by {n} people' });
  };

  // Once the step has closed, what the reader was writing stands above the list, in place of the button.
  const keptSolution = closed && !!publicKey && draft.hasText && !addOpen ? keptWords(draft.value) : '';
  const showAddButton = showWrites && !keptSolution;
  const addLabel = draft.hasText && !closed
    ? t('pathway.solutions.continue', 'Continue your solution')
    : t('pathway.solutions.add', 'Add a solution');

  return (
    <div className={styles.container}>
      {closed && <p className={styles.closed}>{t('pathway.solutions.closed', 'This step is closed. You can still read it.')}</p>}

      {closed && ballot.kind === 'legacy' && ballot.reviewed && (
        <p className={styles.note}>
          {t('pathway.solutions.reviewedOnBallot', 'Some solutions have a review, so only those go on the ballot: {k} of {n}.', { k: ballot.on.size, n: proposalList.length })}
        </p>
      )}

      {/* Who cannot take part here, and why: never a dead end. */}
      {!closed && publicKey && isOrganization && <p className={styles.note}>{msgText(t, tn, BOX.organisation())}</p>}
      {!closed && publicKey && !isOrganization && known && !isMember && !mayTakePart && (
        <p className={styles.note}>
          {msgText(t, tn, BOX.join(community))}{' '}
          <Link className={styles.inlineLink} to={joinTo}>{t('members.join', 'Join')}</Link>
        </p>
      )}
      {!closed && publicKey && !isOrganization && known && isMember && !mayTakePart && (
        <StageGate communityId={communityId} stage="proposals" pathway>{null}</StageGate>
      )}

      <AddSolutionForm
        isOpen={addOpen}
        onClose={closeAdd}
        draft={draft}
        causes={causes}
        closed={closed}
        short={short}
        causesUnread={short && causesFailed}
        onSubmit={handleAdd}
        problem={snap.details ? { title: snap.details.title, text: snap.details.text } : null}
      />

      <ImpactAssessmentForm
        isOpen={assessFor !== null}
        onClose={handleCloseAssess}
        onSubmit={handleSubmitAssess}
        solutionText={assessFor ? (proposals[assessFor]?.text ?? '') : ''}
        submitting={assessSubmitting}
        error={assessError}
        issueId={initiativeId}
        proposalId={assessFor ?? ''}
      />

      {!real && (
        <Modal
          isOpen={reviewFor !== null}
          onClose={resetReview}
          closeOnBackdrop={false}
          title={t('mechanisms.approval.addExpertReview', 'Add expert review')}
          closeLabel={t('common.close', 'Close')}
          footer={
            <Button variant="primary" onClick={handleAddReview} loading={reviewSubmitting} disabled={!canSubmitReview}>
              {t('mechanisms.approval.submitReview', 'Submit review')}
            </Button>
          }
        >
          <div className={styles.reviewForm}>
            <ContextCard body={reviewFor ? (proposals[reviewFor]?.text ?? '') : ''} lines={4}
              ariaLabel={t('pathway.solutions.aboutSolution', 'The solution you are reviewing')} />
            <label className={styles.label} htmlFor={`${uid}-cred`}>{t('mechanisms.approval.credentialsPrompt', 'Your credentials')}</label>
            <input id={`${uid}-cred`} className={styles.input} type="text" value={reviewCredentials} maxLength={120}
              placeholder={t('mechanisms.approval.credentialsPlaceholder', 'Your role and affiliation')}
              onChange={(e) => setReviewCredentials(e.target.value)} />
            <label className={styles.label} htmlFor={`${uid}-assess`}>{t('mechanisms.approval.assessmentPrompt', 'Your assessment')}</label>
            <textarea id={`${uid}-assess`} className={styles.input} value={reviewAssessment} maxLength={700} rows={3}
              onChange={(e) => setReviewAssessment(e.target.value)} />
            <p className={styles.label}>{t('mechanisms.approval.metricsPrompt', 'How will we know this is working?')}</p>
            {reviewMetrics.map((m, i) => (
              <input key={i} className={styles.input} type="text" value={m} maxLength={280}
                aria-label={t('mechanisms.approval.metricPlaceholder', 'A measurable indicator')}
                onChange={(e) => setReviewMetrics((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))} />
            ))}
            <SourcesInput value={reviewSources} onChange={setReviewSources} attempt={reviewSourceTry} label={t('mechanisms.approval.reviewSourcesLabel', 'Evidence (optional)')} />
            <textarea className={styles.input} value={reviewNote} maxLength={500} rows={2}
              aria-label={t('mechanisms.approval.reviewNotePlaceholder', 'A short review note (optional)')}
              onChange={(e) => setReviewNote(e.target.value)} />
          </div>
        </Modal>
      )}

      {!real && mergeSource && (
        <div className={styles.mergeBanner} role="status">
          <GitMerge size={16} aria-hidden />
          <span>{t('mechanisms.approval.mergePickTarget', 'Tap the solution to merge this into')}</span>
          {/* The pressed "Suggest merge" is gone, so the focus goes to the banner that replaced it. */}
          <button type="button" autoFocus className={styles.mergeCancel} onClick={() => setMergeSource(null)}>
            {t('mechanisms.approval.mergeCancel', 'Cancel')}
          </button>
        </div>
      )}

      {/* Above the list, as the Causes section shows a kept cause or reply. */}
      {keptSolution && <KeptText text={keptSolution} onDiscard={draft.clear} />}

      <NewItemsPill kind="solutions" count={held.pending} onShow={() => focusCard(held.showAll())} />

      {topLevel.length === 0 ? (
        <p className={styles.note}>
          {canAct
            ? t('pathway.solutions.empty', 'No solutions yet. Write the first one.')
            : t('pathway.solutions.emptyRead', 'No solutions yet.')}
        </p>
      ) : (
        <ul className={styles.list}>
          {held.visible.map((p, index) => {
            const mine = isMine(p);
            const isWithdrawn = withdrawn.has(p.id);
            const status = isWithdrawn ? null : ballotStatus(p, mine);
            // "Yours. It needs one more backer." says already that there is none.
            const saysNoBacker = mine && ballot.kind === 'rule' && !!status && !status.on && (backersOf[p.id] ?? []).length === 0;
            const reviews = p.expertReviews ?? [];
            const solutionAssessments = assessments.filter((a) => a.proposalId === p.id);
            const elig = eligibleAssessors({ proposal: p, allProposals: proposalList, writers, verifiedKeys, existing: solutionAssessments });
            const canCheck = canAct && !isWithdrawn && eligibilityReady && !!publicKey && elig.keys.includes(publicKey);
            const effects = closed && publicKey && !solutionAssessments.some((a) => same(a.author, publicKey)) ? keptEffects(initiativeId, p.id) : '';
            const answer = solutionAnswer(p.causeId);
            const found = answer.kind === 'cause' ? causes.find((c) => c.comment.id === answer.causeId) : undefined;
            const picking = !real && mergeSource !== null;
            const pickable = picking && p.id !== mergeSource && !isWithdrawn;
            const backed = iBack(p.id);
            return (
              <li
                key={p.id}
                ref={(el) => { if (el) cardRefs.current.set(p.id, el); else cardRefs.current.delete(p.id); }}
                tabIndex={pickable ? 0 : -1}
                data-pathway={index === 0 ? 'first-item' : undefined}
                className={[
                  styles.solution,
                  picking && p.id === mergeSource ? styles.mergeSourceCard : '',
                  pickable ? styles.mergeTargetCard : '',
                ].filter(Boolean).join(' ')}
                {...(pickable
                  ? {
                      role: 'button',
                      onClick: () => handlePickMergeTarget(p.id),
                      onKeyDown: (e: React.KeyboardEvent) => {
                        if (e.target !== e.currentTarget) return;
                        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handlePickMergeTarget(p.id); }
                      },
                    }
                  : {})}
              >
                {pickable && <p className={styles.note}>{t('mechanisms.approval.mergeIntoThis', 'Tap to merge into this')}</p>}
                <p className={styles.text}>{p.text}</p>
                <p className={styles.byline}>
                  <UserIdentity name={name(p.author)} countryCode={profiles[p.author]?.country} size="sm" />
                  {!real && reviews.length > 0 && <span className={styles.meta}>{t('mechanisms.approval.expertReviewed', 'has an expert review')}</span>}
                </p>
                {isWithdrawn ? (
                  <p className={styles.note}>{t('pathway.solutions.withdrawn', 'Withdrawn by its writer')}</p>
                ) : (
                  <>
                    <CauseLine
                      className={styles.cause}
                      causeId={p.causeId}
                      causeText={found?.comment.text}
                      causeRank={found?.rank}
                      causesLoaded={discussionReady && !(causesFailed && (short || !snap.propertiesKnown))}
                    />
                    {!saysNoBacker && <p className={styles.note}>{backersLine(p)}</p>}
                    {status && <p className={status.on ? styles.onBallot : styles.note}>{status.text}</p>}
                    {!real && (p.expertReviewRequests?.length ?? 0) > 0 && reviews.length === 0 && (
                      <p className={styles.note}>
                        {t('mechanisms.approval.reviewPending', '{count} asked for an expert. None has replied yet.', { count: p.expertReviewRequests!.length })}
                      </p>
                    )}
                    {mine && status && !status.on && ballot.kind === 'rule' && !closed && askBackers && (
                      <div className={styles.askBackers}>{askBackers}</div>
                    )}
                    {showWrites && !picking && (
                      <div className={styles.actions}>
                        {/* Nobody is asked to back their own; one backed before can still be taken back. */}
                        {(!mine || backed) && (
                          <button
                            type="button"
                            className={`${styles.backBtn} ${backed ? styles.backBtnOn : ''}`}
                            onClick={() => handleToggleBacking(p.id)}
                            disabled={!canAct || togglingId === p.id}
                            aria-pressed={backed}
                            aria-busy={togglingId === p.id || undefined}
                          >
                            <ThumbsUp size={18} aria-hidden fill={backed ? 'currentColor' : 'none'} />
                            <span>{backed ? t('pathway.solutions.youBack', 'You back this') : t('pathway.solutions.back', 'Back this solution')}</span>
                          </button>
                        )}
                        {canCheck && (
                          <button type="button" className={styles.textBtn} onClick={() => setAssessFor(p.id)}>
                            {t('pathway.solutions.checkEffects', 'Check its effects')}
                          </button>
                        )}
                        {!real && canAct && (
                          <button
                            type="button"
                            className={styles.textBtn}
                            onClick={() => handleRequestReview(p.id)}
                            disabled={requestingId === p.id}
                            aria-pressed={!!(publicKey && p.expertReviewRequests?.includes(publicKey))}
                          >
                            <Microscope size={16} aria-hidden />
                            {t('mechanisms.approval.requestReviewCaption', 'Ask an expert to check it')}
                          </button>
                        )}
                        {!real && canAct && (
                          <button type="button" className={styles.textBtn} onClick={() => setMergeSource(p.id)}>
                            <GitMerge size={16} aria-hidden />
                            {t('mechanisms.approval.suggestMergeCaption', 'Suggest merging it with another')}
                          </button>
                        )}
                        {!real && isExpert && canAct && (
                          <button type="button" className={styles.textBtn} onClick={() => setReviewFor(p.id)}>
                            {t('mechanisms.approval.addExpertReview', 'Add expert review')}
                          </button>
                        )}
                      </div>
                    )}
                    {effects && assessFor !== p.id && (
                      <KeptText text={effects} onDiscard={() => { clearDraft(initiativeId, `effects.${p.id}`); setEffectsGone((n) => n + 1); }} />
                    )}
                    <SolutionDetails
                      commitments={p.commitments ?? []}
                      signs={plainSigns(p.metrics)}
                      now={solutionCount(p.metrics).now}
                      sources={p.sources ?? []}
                      reviews={reviews}
                      assessments={solutionAssessments}
                      name={name}
                      profiles={profiles}
                      trustOf={trustOf}
                      real={real}
                    />
                    {(folded.get(p.id) ?? []).map((m) => (
                      <p key={m.id} className={styles.note}>
                        {t('pathway.solutions.combinedInto', 'Combined into this: “{text}” by {name}', { text: quoteMax(m.text), name: personName(m.author, { midSentence: true }) })}
                      </p>
                    ))}
                  </>
                )}
                {/* Only the writer of this solution sees what waits on them. */}
                {mine && !picking && (
                  <SolutionAuthorPanel
                    real={real}
                    answerable={answerable}
                    reviewRequests={p.expertReviewRequests ?? []}
                    reviewed={reviews.length > 0}
                    mergeSuggestions={p.mergeSuggestions ?? []}
                    targetTextOf={(id) => (proposals[id] ? quoteMax(proposals[id].text) : t('mechanisms.approval.author.unknownTarget', 'another solution'))}
                    authorName={name}
                    profiles={profiles}
                    onDecideMerge={(targetId, decision) => handleDecideMerge(p.id, targetId, decision)}
                    decidingTarget={decidingMerge}
                    t={t}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* After the list (the first solution is on a phone's first screen): the second way to add,
          the rule and the count, then "Main causes". The box holds the main "Add a solution". */}
      {showAddButton && (
        <div className={styles.addRow}>
          <Button
            ref={addButton}
            variant="secondary"
            fullWidth
            leftIcon={<Plus size={18} aria-hidden />}
            onClick={handleOpenAdd}
            disabled={!canOpenAdd && !canGoOn}
          >
            {addLabel}
          </Button>
          {canAct && !showFailed && !(discussionReady && snap.propertiesKnown) && <p className={styles.meta}>{t('causes.align.loading', 'Loading causes…')}</p>}
          {showFailed && (
            <div className={styles.state}>
              <p id={`${uid}-failed`} role="status" className={styles.note}>
                {issueFailed
                  ? t('council.s.issueFailed', 'Part of this issue did not load, so you cannot add a solution yet.')
                  : canGoOn
                    ? t('council.s.causesFailedAgain', 'The causes still did not load. You can wait and try again, or add a solution and say yourself what it answers.')
                    : t('council.s.causesFailed', 'The causes did not load, so you cannot add a solution yet.')}
              </p>
              <Button
                ref={retryButton}
                variant="secondary"
                loading={retryingCauses || retryingIssue}
                aria-describedby={`${uid}-failed`}
                onClick={handleRetry}
              >
                {t('common.retry', 'Try again')}
              </Button>
            </div>
          )}
          {added && <p className={styles.note}>{t('pathway.solutions.added', 'Your solution is added. Ask people to back it.')}</p>}
        </div>
      )}
      <div className={styles.rules}>
        {countLine}
        {!closed && (ruleNeedsBacker
          ? <p className={styles.note}>{t('pathway.solutions.ruleBackerShort', 'A solution goes on the ballot when at least one member other than its writer backs it.')}</p>
          : <p className={styles.note}>{t('pathway.solutions.allOnBallot', 'Back the solutions you support. Every solution goes on the ballot.')}</p>)}
        {canAct && <p className={styles.note}>{t('mechanisms.approval.recorded', 'Recorded under your account. Anyone who can read this issue can look it up.')}</p>}
      </div>

      <TopCausesPanel
        initiativeId={initiativeId}
        solutions={proposalList}
        onCauses={handleCauses}
        onDiscussionData={handleDiscussionData}
        retry={causesRetry}
        needCauses={snap.propertiesKnown ? short : null}
      />
    </div>
  );
};

export default SolutionsBoard;
