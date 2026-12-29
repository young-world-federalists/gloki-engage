import React, { useState, useCallback } from 'react';
import { ChevronDown } from 'lucide-react';
import { resolveInitiativeStageContract } from '../../../services/contracts/initiative';
import { getAllocations, getProposals, getResults } from '../../collaboration/flows/voting/qvApi';
import { getProposals as getApprovalProposals, getImpactAssessments, type ImpactAssessment } from '../../collaboration/flows/voting/approvalApi';
import { getComments, getCommentVotes } from '../../collaboration/flows/discussion/discussionApi';
import { rankCauses, type CauseRank } from '../../../utils/causes';
import { useAppSelector } from '../../../store/hooks';
import { useT } from '../../../i18n';
import { Button, FactList, UserIdentity } from '../../shared';
import { displayNameFor } from '../../../utils/displayName';
import CauseLine from '../CauseLine';
import ImpactAssessmentCard from '../ImpactAssessmentCard';
import styles from './VotePreview.module.scss';
import { useLoadWhenReady } from '../../../hooks/useLoadWhenReady';
import { useContractSync } from '../../collaboration/flows/shared/useContractSync';
import { isDemoDataMode } from '../../../services/dataMode';
import { secretVoteLinkOf } from '../../../services/secretVote';
import { secretDisclosureLines } from '../../../utils/secretDisclosure';
import { useVoters } from '../../../hooks/useVoters';
import { tallyOnBallot, type Allocations } from '../../../services/pathway/ballotRule';
import { plainSigns, solutionCount } from '../../../services/pathway/solutionFields';
import { usePast, usePlanCheck, useVotePlan } from '../../collaboration/flows/voting/QVFlow.plan';

interface QvProposal { id: string; text: string; author: string; timestamp: string | number }
interface ApprovalProposal {
  id: string; text: string; author: string;
  commitments?: string[]; metrics?: string[]; expertReviews?: { metrics: string[] }[]; causeId?: string;
}

interface VotePreviewProps {
  initiativeId: string;
  communityMemberCount?: number;
  /** The hosting community: its members judge a plan's "needs a backer" rule (the mismatch line). */
  communityId?: string;
}

/**
 * S11 P2 — read-only ballot preview shown OUTSIDE the StageGate, only when the
 * current user cannot participate. Genuinely read-only: it resolves the already
 * -registered vote/proposals sub-contracts via `resolveInitiativeStageContract`
 * (a pure `contractRead` — never `useFlowContract`, which can deploy + register)
 * and reads proposals/results. If the vote contract hasn't been initialized yet,
 * there is nothing to preview and it renders null — no deploy, no write path past
 * the gate. Mirrors QVFlow's reviewed-only ballot build; no steppers, no Cast.
 */
const VotePreview: React.FC<VotePreviewProps> = ({ initiativeId, communityId }) => {
  const t = useT();
  // How the vote was set up (`vote_plan`): an issue without one previews as before.
  const votePlan = useVotePlan(initiativeId);
  const plan = votePlan.state === 'plan' ? votePlan.plan : null;
  // An open members vote counts the ballots of the people on its list alone (services/pathway/voters.ts).
  const ofMembers = plan?.v === 2 && plan.mode === 'open';
  const { ids: voterIds } = useVoters(initiativeId, communityId, { want: 'rule' });
  const [allocations, setAllocations] = useState<Allocations | null>(null);
  const [solutionsId, setSolutionsId] = useState<string | null>(null);
  const missed = usePlanCheck(plan, votePlan.key, solutionsId, communityId);
  // With `resultsAfterVoting`, a person sees the hearts only once the vote has ended; a fixed close ends it by the clock.
  const closed = usePast(plan?.rules.close === 'fixed' ? votePlan.closesAt : null);
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);

  // The first read failed: said as that, never as nothing to show.
  const [unread, setUnread] = useState(false);
  const [qv, setQv] = useState<Record<string, QvProposal>>({});
  const [approval, setApproval] = useState<Record<string, ApprovalProposal>>({});
  const [results, setResults] = useState<Record<string, number>>({});
  // Causes ranked in the discussion contract (S35 F2, Task 11) — resolved
  // read-only alongside the vote/proposals sub-contracts below.
  const [causes, setCauses] = useState<CauseRank[]>([]);
  // Impact assessments (Task 14) — same approval contract as `approval`,
  // isolated so a failed read never blanks the read-only preview.
  const [assessments, setAssessments] = useState<ImpactAssessment[]>([]);
  // An issue that votes by secret ballot must not be described as an open vote.
  const [secret, setSecret] = useState(false);

  // Read again on the issue's own events too, so that a vote made secret while this page is
  // open says so here without a reload. Every reader of the issue reads it alike.
  const readSecretLink = useCallback(() => {
    if (!serverUrl || !publicKey || !initiativeId) return;
    void secretVoteLinkOf(serverUrl, publicKey, initiativeId).then((link) => setSecret(link !== 'open'), () => undefined);
  }, [serverUrl, publicKey, initiativeId]);

  const fetchData = useCallback(async () => {
    if (!serverUrl || !publicKey || !initiativeId) return;
    try {
      // Read-only: resolve the already-registered sub-contracts (no deploy/register).
      const [voteRef, propRef, discRef] = await Promise.all([
        resolveInitiativeStageContract(serverUrl, publicKey, initiativeId, 'voteContractId'),
        resolveInitiativeStageContract(serverUrl, publicKey, initiativeId, 'proposalsContractId'),
        resolveInitiativeStageContract(serverUrl, publicKey, initiativeId, 'discussionContractId'),
      ]);
      if (!voteRef?.contractId) return; // nothing initialized yet → nothing to preview
      readSecretLink();
      setSolutionsId(propRef?.contractId ?? null);
      const [p, r, ap, discussion, ia, ballots] = await Promise.all([
        getProposals(serverUrl, publicKey, voteRef.contractId),
        getResults(serverUrl, publicKey, voteRef.contractId),
        propRef?.contractId ? getApprovalProposals(serverUrl, publicKey, propRef.contractId) : Promise.resolve(null),
        discRef?.contractId
          ? Promise.all([
              getComments(serverUrl, publicKey, discRef.contractId),
              getCommentVotes(serverUrl, publicKey, discRef.contractId),
            ]).catch(() => null)
          : Promise.resolve(null),
        propRef?.contractId
          ? getImpactAssessments(serverUrl, publicKey, propRef.contractId).catch(() => [])
          : Promise.resolve([]),
        ofMembers ? getAllocations(serverUrl, publicKey, voteRef.contractId) : Promise.resolve(null),
      ]);
      setAllocations((ballots as Allocations | null) ?? null);
      setUnread(false);
      setQv((p as Record<string, QvProposal>) || {});
      setResults((r as Record<string, number>) || {});
      if (ap) setApproval(ap as Record<string, ApprovalProposal>);
      if (discussion) {
        const [comments, votes] = discussion;
        setCauses(rankCauses(comments, votes));
      }
      setAssessments((ia as ImpactAssessment[]) || []);
    } catch (err) { console.error('VotePreview fetch failed:', err); setUnread(true); }
  }, [serverUrl, publicKey, initiativeId, readSecretLink, ofMembers]);

  useLoadWhenReady(fetchData);
  useContractSync(initiativeId, readSecretLink);

  const list = Object.values(qv).sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  const merged = list.map((q) => {
    const twin = approval[q.id];
    const reviews = twin?.expertReviews ?? [];
    const found = twin?.causeId ? causes.find((c) => c.comment.id === twin.causeId) : undefined;
    // Task 14 — author-proposed indicators + expert-validated metrics, deduped.
    const metrics = Array.from(new Set([...plainSigns(twin?.metrics), ...reviews.flatMap((rv) => rv.metrics)]));
    return {
      id: q.id,
      text: twin?.text ?? q.text,
      author: twin?.author ?? q.author,
      reviewed: reviews.length > 0,
      commitments: twin?.commitments ?? [],
      metrics,
      now: solutionCount(twin?.metrics).now,
      causeId: twin?.causeId,
      causeText: found?.comment.text,
      causeRank: found?.rank,
      assessments: assessments.filter((a) => a.proposalId === q.id),
    };
  });
  const reviewed = merged.filter((m) => m.reviewed);
  // A planned vote's ballot is the plan's list, in its order; older votes keep the ballot they had.
  const ballot = plan
    ? plan.ballot.flatMap((id) => merged.filter((m) => m.id === id))
    : reviewed.length > 0 ? reviewed : merged;
  const isSecret = secret || votePlan.secretSaid;
  // Hearts so far: a secret vote's only once counted (nothing is read before); a planned open vote's
  // only after the vote ends when its rule shows results after voting (this reader cannot vote).
  const counted = ofMembers && plan ? (allocations && voterIds ? tallyOnBallot(allocations, plan.ballot, voterIds).totals : null) : results;
  const showHearts = !plan
    ? true
    : isSecret
      ? Object.keys(results).length > 0
      : counted !== null && (!plan.rules.resultsAfterVoting || closed);

  // Not known yet: no ballot rather than the old one for a vote that may be planned.
  if (votePlan.state === 'loading') return null;
  if (votePlan.state === 'unreadable' || votePlan.state === 'error') {
    return (
      <div className={styles.preview}>
        <p className={styles.previewHead}>{t('pathway.vote.planUnreadable', 'We could not read how this vote was set up, so no ballot is shown. Try again, or reload the page.')}</p>
      </div>
    );
  }
  if (unread && list.length === 0) {
    return (
      <div className={styles.preview}>
        <p className={styles.previewHead}>{t('pathway.vote.readFailed', 'We could not read this just now. Check your connection and try again.')}</p>
        <div><Button variant="secondary" size="sm" onClick={() => void fetchData()}>{t('common.retry', 'Try again')}</Button></div>
      </div>
    );
  }
  if (ballot.length === 0) return null;

  return (
    <div className={styles.preview}>
      <p className={styles.previewHead}>{t('pathway.vote.previewHead', 'This is the ballot, for reading only.')}</p>
      {isSecret
        ? <FactList lines={secretDisclosureLines(t)} />
        : <FactList lines={[t('pathway.vote.factOpen', 'Not secret: anyone who can read this issue can see who gave hearts to what.')]} />}
      {missed.length > 0 && (
        <p className={styles.disclosure}>{t('pathway.vote.planMismatch', 'This ballot leaves out a solution that met the rule.')}</p>
      )}
      {!isSecret && !plan && reviewed.length > 0 && merged.length > reviewed.length && (
        <p className={styles.disclosure}>
          {isDemoDataMode()
            ? t('mechanisms.qv.notOnBallot', 'Solutions left off this ballot because no expert has reviewed them: {n}. An expert here is someone at least one person has named as one. Nobody checks it.', { n: merged.length - reviewed.length })
            : t('pathway.vote.offBallotNoReview', 'Left off this ballot because they have no review: {n}.', { n: merged.length - reviewed.length })}
        </p>
      )}
      {ballot.map((s, i) => (
        <div key={s.id} className={styles.sol}>
          <span className={styles.count}>{t('mechanisms.qv.solutionN', 'Solution {i} of {n}', { i: i + 1, n: ballot.length })}</span>
          <p className={styles.solText}>{s.text}</p>
          {/* A planned ballot reads text, then who wrote it, then what it answers. */}
          {plan && <UserIdentity name={displayNameFor(profiles[s.author], s.author)} countryCode={profiles[s.author]?.country} size="sm" />}
          <CauseLine
            className={styles.causeChip}
            causeId={s.causeId}
            causeText={s.causeText}
            causeRank={s.causeRank}
            causesLoaded={causes.length > 0}
          />
          {!plan && <UserIdentity name={displayNameFor(profiles[s.author], s.author)} countryCode={profiles[s.author]?.country} size="sm" />}
          {showHearts && <span className={styles.count}>{t('mechanisms.qv.votesCount', 'Hearts: {n}', { n: Math.round(counted?.[s.id] || 0) })}</span>}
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
        </div>
      ))}
    </div>
  );
};

export default VotePreview;
