import React from 'react';
import { useNavigate } from 'react-router-dom';
import StageGate from '../../community/StageGate';
import VoteStage from '../../stages/VoteStage';
import VoteExplainer from './VoteExplainer';
import VotePreview from './VotePreview';
import { useIssueSnapshot } from '../../../hooks/useIssueSnapshot';
import { SECRET_BALLOT_PROPERTY } from '../../../services/contracts/secretBallot';
import { useCommunityTrust } from '../../../hooks/useCommunityTrust';
import { useOrganization } from '../../../hooks/useOrganization';
import { useVoters } from '../../../hooks/useVoters';
import { useAppSelector } from '../../../store/hooks';
import { useI18n } from '../../../i18n';
import { Banner, Button } from '../../shared';
import { BOX, msgText } from '../../../services/pathway/progressMessages';
import { useVotePlan } from '../../collaboration/flows/voting/QVFlow.plan';
import type { BoxFacts } from '../nowNext';
import { useJoinPath } from '../nowNext/join';
import styles from './VoteEngage.module.scss';

interface VoteEngageProps {
  /** The initiative contract id — the shared parent contract. */
  initiativeId: string;
  /** Hosting community — gates the ballot via {@link StageGate}. */
  communityId: string;
  /** Active community member count — denominator for the turnout footer. */
  communityMemberCount?: number;
  /** A secret vote's numbers as the ballot reads them, for the issue page's box. */
  onSecretFacts?: (facts: BoxFacts | null) => void;
  /** Demo pages only: after the reader's open ballot went in. */
  onDemoWrote?: () => void;
  /** Whether the reader's open ballot holds hearts that were not sent (QVFlow). */
  onUnsentHearts?: (unsent: boolean) => void;
  /**
   * The issue page's answer on membership: false shows how to join, whatever the member list
   * says (a reader whose node does not hold the community cannot read it). Left out, the list decides.
   */
  member?: boolean | null;
  /** The reader's node holds the community: where "Join in" goes (`joinPath`). Default true. */
  holdsCommunity?: boolean;
  /** The community's name as the page knows it (for a non-member, from its public copy). */
  communityName?: string;
}

/**
 * The Vote stage's **Engage** slot, the body of the issue page's ballot
 * section (IssuePage.slots.tsx). S11 P2: the "how this vote works" explainer and a
 * read-only ballot preview live OUTSIDE the `StageGate` so the mechanism is
 * auditable before verifying — but ONLY for visitors who cannot vote (W3 3.7:
 * participants get the ballot's own "How hearts work" guide, so showing both
 * double-explained the same mechanism). The interactive quadratic ballot
 * ({@link VoteStage}) stays gated by the community's per-stage trust rule.
 * The preview does pure reads, so no write path leaks past the gate.
 */
const VoteEngage: React.FC<VoteEngageProps> = ({
  initiativeId, communityId, communityMemberCount, onSecretFacts, onDemoWrote, onUnsentHearts, member, holdsCommunity = true, communityName: givenName,
}) => {
  const { t, tn } = useI18n();
  const navigate = useNavigate();
  const joinTo = useJoinPath(communityId, holdsCommunity);
  const { canCurrentUserParticipate, isReady, isMember } = useCommunityTrust(communityId);
  // Nothing of the community can be read by someone whose node does not hold it.
  const voters = useVoters(initiativeId, member === false ? undefined : communityId, { want: 'rule' });
  const { isOrganization } = useOrganization();
  const me = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const nameRead: unknown = useAppSelector((s) => s.communities.communityProperties[communityId]?.name);
  const communityName = (typeof nameRead === 'string' ? nameRead : '') || givenName || '';
  // Whether the vote is (or is about to be) secret, from the issue's shared reading: the gate's
  // line for a member who is not verified differs. Nothing here reads the ballot.
  const { state: planState, secretSaid } = useVotePlan(initiativeId);
  // A secret vote's voter list exists once the issue links to its ballot (an author's set-up). Until
  // then the gate says neither "you are not on the list" nor "you can vote until it closes".
  const link = useIssueSnapshot(initiativeId).properties[SECRET_BALLOT_PROPERTY];
  const listMade = typeof link === 'string' && link.trim() !== '';
  const known = planState !== 'loading' && planState !== 'error';
  const voteMode = !known ? undefined : !secretSaid ? 'open' : listMade ? 'secret' : undefined;
  // Mirror StageGate's loading grace (reads are harmless in the mock): assume
  // participation while permissions load, so we don't flash the preview.
  // In a members vote the people on its list can; while the list is unknown the gate says so, alone.
  const canVote = !isReady || (voters.who === 'members'
    ? !isOrganization && (voters.status !== 'ready' || voters.mayVote(me ?? ''))
    : canCurrentUserParticipate('vote'));
  // The people who cannot act (PLAN.md 5.5.1): an organisation, and someone who has not joined
  // (by the page's answer when it gives one, as the box does).
  const listSaysNot = Array.isArray(members) && !!me && !isMember(me);
  const notMember = isReady && !isOrganization && voters.rule !== 'anyone' && (member !== undefined ? member === false : listSaysNot);

  return (
    <div className={styles.engage}>
      {isOrganization ? (
        <Banner tone="info">{msgText(t, tn, BOX.organisation())}</Banner>
      ) : notMember ? (
        <Banner
          tone="info"
          action={<Button size="sm" onClick={() => navigate(joinTo)}>{t('gate.join', 'Join in')}</Button>}
        >
          {msgText(t, tn, communityName ? BOX.join(communityName) : BOX.joinThis())}
        </Banner>
      ) : (
        <StageGate communityId={communityId} stage="vote" issueId={initiativeId} voteMode={voteMode} pathway>
          <VoteStage initiativeId={initiativeId} communityMemberCount={communityMemberCount} communityId={communityId} onSecretFacts={onSecretFacts} onDemoWrote={onDemoWrote} onUnsentHearts={onUnsentHearts} />
        </StageGate>
      )}
      {!canVote && (
        <>
          <VoteExplainer />
          <VotePreview initiativeId={initiativeId} communityMemberCount={communityMemberCount} communityId={communityId} />
        </>
      )}
    </div>
  );
};

export default VoteEngage;
