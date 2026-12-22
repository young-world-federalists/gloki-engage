import React from 'react';
import { useNavigate } from 'react-router-dom';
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
  /** Hosting community: the board reads its members and rules to say who may take part. */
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
 * The Solution (proposals) stage's **Engage** slot in the older issue cards
 * (`InitiativeStageCard`, the feed's engage panel). It wraps {@link ProposalsStage},
 * whose board shows the solutions to every reader and says itself who cannot
 * take part. The issue page uses `SolutionsSection` instead.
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
      {/* No gate around the board: anyone who can read the issue reads the solutions, and the
          board itself says who cannot take part and why (non-members, organisations, the
          verified rule). */}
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
    </div>
  );
};

export default SolutionEngage;
