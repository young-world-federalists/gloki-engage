import React from 'react';
import { useNavigate } from 'react-router-dom';
import StageGate from '../../community/StageGate';
import ProposalsStage from '../../stages/ProposalsStage';
import { Banner, Button } from '../../shared';
import { useI18n } from '../../../i18n';
import { useAppSelector } from '../../../store/hooks';
import { useCommunityTrust } from '../../../hooks/useCommunityTrust';
import { useVerificationRegistry } from '../../../hooks/useVerificationRegistry';
import { secretVoteOffered } from '../../../services/secretVote';
import styles from './SolutionEngage.module.scss';

interface SolutionEngageProps {
  /** The initiative contract id — the shared parent contract. */
  initiativeId: string;
  /** Hosting community — gates the proposals participation via {@link StageGate}. */
  communityId: string;
  /** Initiative title, forwarded to ProposalsStage. */
  title: string;
  /** Host coordinates, forwarded to ProposalsStage. */
  hostServer: string;
  hostAgent: string;
  /** Active member count — denominator for the solutions threshold. */
  communityMemberCount?: number;
  /** Community display name, threaded through to the Top causes panel's
   *  discussion status badge (S35 fix-round F4 pattern). */
  communityName?: string;
}

/**
 * Above the solutions, for a member who may take part here but whose community
 * lets only verified members vote: how many vouches they need, and that a
 * secret vote's voter list is fixed early. The number is the verification
 * contract's (useVerificationRegistry's `required`), never a fixed four.
 * Nothing until the community's rules and the person's own standing are read.
 */
const VoteNeedsVerifying: React.FC<{ communityId: string }> = ({ communityId }) => {
  const { t, tn } = useI18n();
  const navigate = useNavigate();
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const { isReady, ruleFor, isMember, trustKnown, currentUserTrust, currentUserVouchCount, canCurrentUserParticipate } =
    useCommunityTrust(communityId);
  const { required, phase } = useVerificationRegistry();

  if (!publicKey || !isReady || !trustKnown(publicKey)) return null;
  if (ruleFor('vote') !== 'verified' || currentUserTrust === 'verified' || !isMember(publicKey)) return null;
  // Where the Solutions stage itself turns the person away, its gate already says all this.
  if (!canCurrentUserParticipate('proposals')) return null;

  const need = required > 0 && phase !== 'founder'
    ? tn('pathway.verify.needToVote', required, {
        one: 'To vote on this issue you need 1 vouch from a verified person. You have {n}.',
        other: 'To vote on this issue you need {r} vouches from verified people. You have {n}.',
      }, { r: required, n: Math.min(currentUserVouchCount, required) })
    : t('pathway.verify.needToVoteNoCount', 'To vote on this issue you need to be verified.');
  const when = secretVoteOffered()
    ? t('pathway.verify.secretList', "A secret vote's voter list is fixed when it is set up, so get verified before then.")
    : t('pathway.verify.openLate', 'If you are verified before voting ends, you can still vote.');

  return (
    <Banner
      tone="info"
      action={
        <Button size="sm" variant="ghost" onClick={() => navigate('/identity/verification')}>
          {t('gate.getVerified', 'Get verified')}
        </Button>
      }
    >
      {need} {when}
    </Banner>
  );
};

/**
 * The Solution (proposals) stage's **Engage** slot, rendered inside the shared
 * `InitiativeStageCard`. It WRAPS the existing rich {@link ProposalsStage} — the
 * proposal slate + support + merge/expert-review panel — so that richness is
 * preserved exactly (spec §3: "keeps its richness but gains hierarchy"). The card
 * shell owns the read chrome (headline, byline, meta); this slot only carries the
 * participation UI, gated by the community's per-stage trust rule ({@link StageGate}).
 *
 * Carries its own StageGate so callers must render it OUTSIDE any shared gate to
 * avoid double-gating (mirrors MandateEngage).
 */
const SolutionEngage: React.FC<SolutionEngageProps> = ({
  initiativeId,
  communityId,
  title,
  hostServer,
  hostAgent,
  communityMemberCount,
  communityName,
}) => {
  return (
    <div className={styles.engage}>
      <VoteNeedsVerifying communityId={communityId} />
      <StageGate communityId={communityId} stage="proposals">
        <ProposalsStage
          variant="dashboard"
          initiativeId={initiativeId}
          communityId={communityId}
          title={title}
          hostServer={hostServer}
          hostAgent={hostAgent}
          communityMemberCount={communityMemberCount}
          communityName={communityName}
        />
      </StageGate>
    </div>
  );
};

export default SolutionEngage;
