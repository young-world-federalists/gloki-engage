import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../../i18n';
import { useAppSelector, useAppDispatch } from '../../store/hooks';
import { fetchCommunityMembers, fetchCommunityActiveMembers } from '../../store/slices/communitiesSlice';
import type { Collaboration } from '../../services/contracts/community';
import type { UserIdentityProps } from '../shared';
import InitiativeStageCard, { type StagePost } from '../initiative/InitiativeStageCard';
import { useInitiativePost } from '../initiative/useInitiativePost';
import MandateEngage from '../initiative/stages/MandateEngage';
import { useMandateJourney } from '../initiative/useMandateJourney';

interface MandateActivityCardProps {
  item: Collaboration;
  communityId: string;
  authorName: string;
  authorKey?: string;
  trustState: UserIdentityProps['trustState'];
  vouchCount: number;
  /**
   * Host coordinates (ActivityCard passes the same set to every stage card). The
   * mandate page route itself is host-agnostic (`/mandate/:communityId/:id`), but
   * the per-initiative stage strip's Discussion link needs them.
   */
  hostServer: string;
  hostAgent: string;
  expanded: boolean;
  onToggle: () => void;
  communityName?: string;
}

/**
 * The Mandate-stage community-page card: the shared two-part
 * {@link InitiativeStageCard} (Read summary over an Engage panel) wired to a
 * Mandate post. Mandate is the LAST pipeline stage, so there is **no advance
 * control**. The Engage slot ({@link MandateEngage}) carries the journey recap
 * plus the gated conviction-staking action; the single blue "View the published
 * mandate" (owned by the shell) routes to the mandate page. A vote that ended with
 * no winner publishes no mandate: the card then offers no link to one, its collapsed
 * line says so, and the panel offers nothing to back.
 */
const MandateActivityCard: React.FC<MandateActivityCardProps> = ({
  item,
  communityId,
  authorName,
  authorKey,
  trustState,
  vouchCount,
  hostServer,
  hostAgent,
  expanded,
  onToggle,
  communityName,
}) => {
  const t = useT();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const communityMembers = useAppSelector((s) => s.communities.communityMembers);
  const communityActiveMembers = useAppSelector((s) => s.communities.communityActiveMembers);
  const profiles = useAppSelector((s) => s.communities.profiles);

  // Active-member count feeds useInitiativePost (mirrors ProblemActivityCard).
  useEffect(() => {
    if (!serverUrl || !publicKey || !communityId) return;
    if (!communityMembers[communityId]) {
      dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
    }
    if (communityActiveMembers[communityId] === undefined) {
      dispatch(fetchCommunityActiveMembers({ serverUrl, publicKey, contractId: communityId }));
    }
  }, [serverUrl, publicKey, communityId, communityMembers, communityActiveMembers, dispatch]);

  const memberCount = Array.isArray(communityMembers[communityId]) ? communityMembers[communityId].length : 0;
  const activeMemberCount = communityActiveMembers[communityId] ?? memberCount;

  const { post } = useInitiativePost(item.id, activeMemberCount, item.title);
  // Read here, not in the panel, so the collapsed line knows how the vote ended. The panel
  // takes this one read (it reads nothing itself).
  const journey = useMandateJourney(item.id);
  // Known once the vote's summary is read. The link to a published mandate waits for it.
  const noWinner = !!journey.vote && !journey.vote.winnerText;
  const showOpen = journey.loaded && !noWinner;

  const fullPost: StagePost = {
    stage: 'mandate',
    title: item.title || undefined,
    headline: post.headline || item.title || t('community.untitled', 'Untitled issue'),
    byline: authorName ? t('community.startedBy', 'Started by {name}', { name: authorName }) : undefined,
    authorKey,
    authorCountry: authorKey ? profiles[authorKey]?.country : undefined,
    createdAt: item.createdAt,
    sdg: post.sdg,
    countryCount: post.countryCount,
    source: post.source,
  };

  const openMandate = () => navigate(`/mandate/${communityId}/${item.id}`);

  return (
    <InitiativeStageCard
      post={fullPost}
      trustState={trustState}
      vouchCount={vouchCount}
      expanded={expanded}
      onToggle={onToggle}
      stageNav={{ communityId, initiativeId: item.id, hostServer, hostAgent }}
      onOpen={showOpen ? openMandate : undefined}
      openLabel={showOpen ? t('card.viewMandate', 'View the published mandate') : undefined}
      collapsedTeaser={noWinner
        ? t('pathway.mandate.teaserNoWinner', 'The vote ended with no winner.')
        : t('card.teaserMandate', 'Community mandate')}
      communityName={communityName}
    >
      {/* Shell appends its own blue "View the published mandate" — suppress the
          recap's duplicate so there's a single CTA. */}
      <MandateEngage initiativeId={item.id} communityId={communityId} showViewMandate={false} journey={journey} />
    </InitiativeStageCard>
  );
};

export default MandateActivityCard;
