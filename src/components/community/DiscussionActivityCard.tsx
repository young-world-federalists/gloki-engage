import React, { useEffect } from 'react';
import { useT } from '../../i18n';
import { useAppSelector, useAppDispatch } from '../../store/hooks';
import { fetchCommunityMembers, fetchCommunityActiveMembers } from '../../store/slices/communitiesSlice';
import type { Collaboration } from '../../services/contracts/community';
import type { UserIdentityProps } from '../shared';
import InitiativeStageCard, { type StagePost } from '../initiative/InitiativeStageCard';
import { useInitiativePost } from '../initiative/useInitiativePost';
import DiscussionEngage from '../initiative/stages/DiscussionEngage';
import StageAdvanceBar from '../collaboration/StageAdvanceBar';

interface DiscussionActivityCardProps {
  item: Collaboration;
  communityId: string;
  authorName: string;
  authorKey?: string;
  trustState: UserIdentityProps['trustState'];
  vouchCount: number;
  hostServer: string;
  hostAgent: string;
  expanded: boolean;
  onToggle: () => void;
  /** Community display name, threaded through to the discussion status pill's
   *  scoped Consensus sentence (S35 fix-round F4). */
  communityName?: string;
}

/**
 * The Discussion-stage community-page card: the shared two-part
 * {@link InitiativeStageCard} (Read summary over an Engage panel) wired to the
 * initiative post. The chin's persistent DiscussionPill is the single entry to
 * the discussion page (W3 — the duplicate blue open button is gone, matching
 * the Solution/Vote cards' pill-only chin). The Engage slot
 * ({@link DiscussionEngage}) shows a live, per-initiative preview (or a
 * friendly empty state for un-started discussions). Above it, under the
 * card's strip, {@link StageAdvanceBar} (discussion → proposals) tells every
 * member what comes next and who starts it, and gives the authors the move.
 */
const DiscussionActivityCard: React.FC<DiscussionActivityCardProps> = ({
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
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const communityMembers = useAppSelector((s) => s.communities.communityMembers);
  const communityActiveMembers = useAppSelector((s) => s.communities.communityActiveMembers);
  const profiles = useAppSelector((s) => s.communities.profiles);

  // Active-member count feeds useInitiativePost + the participation meter
  // denominator (mirrors MandateActivityCard / SolutionActivityCard).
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

  const fullPost: StagePost = {
    stage: 'discussion',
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

  return (
    <InitiativeStageCard
      post={fullPost}
      trustState={trustState}
      vouchCount={vouchCount}
      expanded={expanded}
      onToggle={onToggle}
      stageNav={{ communityId, initiativeId: item.id, hostServer, hostAgent }}
      communityName={communityName}
      collapsedTeaser={t('card.teaserDiscussion', 'Name a cause')}
    >
      {/* Discussion → proposals, above the stage's content. Ungated, so omit
          ready/notReadyReason — the bar defaults to ready. */}
      <StageAdvanceBar
        initiativeId={item.id}
        communityId={communityId}
        stage="discussion"
        hostServer={hostServer}
        hostAgent={hostAgent}
      />
      <DiscussionEngage initiativeId={item.id} />
    </InitiativeStageCard>
  );
};

export default DiscussionActivityCard;
