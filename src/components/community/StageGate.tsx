import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Banner, Button } from '../shared';
import { useI18n } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import { useOrganization } from '../../hooks/useOrganization';
import { useMemberList, useVoters } from '../../hooks/useVoters';
import type { PipelineStage } from '../../services/trust';
import { BOX, VOTERS, msgText } from '../../services/pathway/progressMessages';
import { isAmong } from '../../services/pathway/voters';
import { isDemoDataMode } from '../../services/dataMode';
import { useJoinPath } from '../initiative/nowNext/join';

interface Props {
  communityId: string;
  stage: PipelineStage;
  /**
   * The issue, at its Vote and Mandate: the gate then follows the vote's own rule (hooks/useVoters.ts).
   * In a members vote the people on its list may vote and any member may back the mandate. Left out,
   * the community's rule for the stage.
   */
  issueId?: string;
  /** The participation flow to gate. Always-visible read-only content stays OUTSIDE this. */
  children: React.ReactNode;
  /**
   * The Vote stage only: whether its vote is open or secret, for the line a member who is not
   * verified reads (PLAN.md 5.5.1). Left out, the general line.
   */
  voteMode?: 'open' | 'secret';
  /**
   * On the issue page (DESIGN_SYSTEM.md, "Pathway screens"): no title, since the body already
   * says who may take part, and the action as a secondary button, so the gate brings no type
   * style of its own (no Atkinson 600, no white label). Elsewhere the gate keeps its look.
   */
  pathway?: boolean;
}

/**
 * Renders the stage flow when the current user may act; otherwise a friendly,
 * non-dead-end blocked state explaining the rule and offering a path forward.
 * Read-only content (titles, tallies) lives outside this wrapper and stays visible.
 * The hook's canCurrentUserParticipate already encodes membership + trust, so the
 * gate only needs the rule + the user's vouch count to word the message.
 */
const StageGate: React.FC<Props> = ({ communityId, stage, issueId, children, voteMode, pathway = false }) => {
  const { t, tn } = useI18n();
  const navigate = useNavigate();
  const { canCurrentUserParticipate, ruleFor, isMember, currentUserVouchCount, isReady } = useCommunityTrust(communityId);
  const { isOrganization } = useOrganization();
  const me = useAppSelector((s) => s.user.publicKey);
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const membersLoading = useAppSelector((s) => s.communities.membersLoading[communityId]);
  const ofVote = stage === 'vote' || stage === 'mandate' ? issueId : undefined;
  const voters = useVoters(ofVote, ofVote ? communityId : undefined, { want: 'rule' });
  const { members: memberList } = useMemberList(ofVote ? communityId : undefined);
  // Vouches needed now, from the verification contract (fewer than four while the network is small).
  const { required, phase, status: registryStatus, error: registryError } = useVerificationRegistry();
  // "Join in" goes where every "Join" of the issue page goes (nowNext/join.ts): to the community for a
  // reader whose node holds it, to joining an open community the reader has not joined, else to an invitation.
  const holds = useAppSelector((s) => isDemoDataMode()
    || s.user.contracts.some((c) => c.id.toLowerCase() === communityId.toLowerCase() && c.role !== 'guest'));
  const joinTo = useJoinPath(communityId, holds);

  const join = (
    <Banner
      tone="info"
      title={pathway ? undefined : t('gate.members.title', 'Members only')}
      action={
        <Button size="sm" variant={pathway ? 'secondary' : 'primary'} onClick={() => navigate(joinTo)}>
          {t('gate.join', 'Join in')}
        </Button>
      }
    >
      {t('gate.members.body', 'Join this community to take part here. You can keep reading either way.')}
    </Banner>
  );

  // S33 — organizations never participate, at any stage, on any rule. This has
  // to come BEFORE the trust checks: pilot communities open their stages to
  // 'anyone', which would otherwise let an institution deliberate and vote
  // alongside people. Reading stays open; only acting is blocked.
  if (isOrganization) {
    return (
      <Banner
        tone="info"
        title={pathway ? undefined : t('gate.org.title', 'Organisations don’t take part here')}
        action={
          <Button size="sm" variant={pathway ? 'secondary' : 'primary'} onClick={() => navigate('/organization')}>
            {t('gate.org.action', 'See finished mandates')}
          </Button>
        }
      >
        {t(
          'gate.org.body',
          'Discussing and voting are for people, each with an equal say. Organisations can read the communities that are open to anyone.',
        )}
      </Banner>
    );
  }

  // The vote's own rule. While it is read, and when its plan cannot be, the ballot below says so itself.
  if (ofVote && (voters.status === 'loading' || (stage === 'vote' && voters.missing === 'plan'))) return <>{children}</>;
  if (ofVote && voters.who === 'members') {
    if (stage === 'mandate' ? isAmong(memberList, me) : voters.mayVote(me ?? '')) return <>{children}</>;
    if (voters.missing === 'list') {
      return (
        <Banner
          tone="warning"
          action={
            <Button size="sm" variant={pathway ? 'secondary' : 'primary'} onClick={() => void voters.retry()}>
              {t('common.retry', 'Try again')}
            </Button>
          }
        >
          {msgText(t, tn, VOTERS.unread())}
        </Banner>
      );
    }
    if (voters.joinedLate) return <Banner tone="info">{msgText(t, tn, VOTERS.joinedLate())}</Banner>;
    return join;
  }

  // While loading, don't flash a block: show the flow (reads are harmless in the mock).
  // Loading lasts until the answers the rule needs are in: the member list (else a
  // member reads "Members only, Join in"), and for "verified" the verification
  // list (else a verified member reads "Verified members only"). A read that
  // failed ends the wait, and the gate then blocks as before.
  const rule = isReady ? ruleFor(stage) : null;
  const waitingForMembers = rule !== 'anyone' && !Array.isArray(members) && membersLoading !== false;
  const waitingForRegistry = rule === 'verified' && !registryStatus && !registryError;
  if (!isReady || waitingForMembers || waitingForRegistry || canCurrentUserParticipate(stage)) return <>{children}</>;

  // Membership first: someone who has not joined needs to join, however many vouches they have.
  if (ruleFor(stage) === 'verified' && isMember(me ?? '')) {
    const counted = required > 0 && phase !== 'founder';
    const have = Math.min(currentUserVouchCount, required);
    const body = stage === 'vote' && voteMode === 'secret'
      // A secret vote's list was fixed when it started: getting verified counts for the next one.
      ? msgText(t, tn, BOX.notOnListUnverified())
      : stage === 'vote' && voteMode === 'open'
        ? msgText(t, tn, counted ? BOX.verifyVote(required, have) : BOX.verifyVoteNoCount())
        : counted
          ? tn('pathway.verify.gateBody', required, {
              one: 'Only verified members can take part here. You need 1 vouch from a verified person; you have {n}. Ask people who know you.',
              other: 'Only verified members can take part here. You need {r} vouches from verified people; you have {n}. Ask people who know you.',
            }, { r: required, n: have })
          : t('pathway.verify.gateBodyNoCount', 'Only verified members can take part here. Ask people who know you to vouch for you.');
    return (
      <Banner
        tone="warning"
        title={pathway ? undefined : t('gate.verified.title', 'Verified members only')}
        action={
          <Button size="sm" variant={pathway ? 'secondary' : 'primary'} onClick={() => navigate('/identity/verification')}>
            {t('gate.getVerified', 'Get verified')}
          </Button>
        }
      >
        {body}
      </Banner>
    );
  }

  // The user isn't a member, under 'members' or 'verified' ('anyone' never blocks)
  return join;
};

export default StageGate;
