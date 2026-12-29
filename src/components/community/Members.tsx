import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useAppSelector } from '../../store/hooks';
import type { IProfile } from '../../services/interfaces';
import ApprovalDialog from './dialogs/ApprovalDialog';
import { useAlert } from '../shared/useAlert';
import styles from './Members.module.scss';
import { requestJoin } from '../../services/contracts/community';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { Users, Share2 } from 'lucide-react';
import { UserIdentity, Button, EmptyState, Badge, PeopleCount, PersonFigure } from '../shared';
import { SmartImage } from '../shared/connectivity';
import { displayNameFor } from '../../utils/displayName';
import type { TrustState } from '../../services/trustModel';
import { eventStreamService } from '../../services/eventStream';
import type { BlockchainEvent } from '../../services/eventStream';
import { useT, useTn } from '../../i18n';
import { communityAccess } from '../../services/contracts/glokiEngageCommunity';
import LetIn from './LetIn';
import GroupLink from './GroupLink';
import WaitingList from './WaitingList';
import VoteRuleNote from './VoteRuleNote';
import { isPilot } from '../../appMode';

interface MemberItemProps {
  publicKey: string;
  profile: IProfile | null;
  showApproveButton?: boolean;
  isApproved?: boolean;
  onApprove?: () => void;
  trustState?: TrustState;
  vouchCount?: number;
  /** The signed-in person's own row. */
  isYou?: boolean;
}

// A long id is shown by its two ends; the whole id is in the row's title.
const shortId = (id: string): string => (id.length > 14 ? `${id.slice(0, 6)}…${id.slice(-4)}` : id);

const MemberItem: React.FC<MemberItemProps> = ({
  publicKey,
  profile,
  showApproveButton = false,
  isApproved = false,
  onApprove,
  trustState,
  isYou = false,
}) => {
  const t = useT();
  const fullName = displayNameFor(profile);
  const displayName = fullName || t('members.unknown', 'Member without a name');
  const profileImage = profile?.userPhoto;

  return (
    <li className={styles.memberCard}>
      <div className={styles.memberAvatar}>
        {profileImage ? (
          <SmartImage
            src={profileImage}
            alt={displayName}
            fallbackLabel={displayName}
            size={40}
            rounded
            className={styles.avatarImage}
          />
        ) : (
          <div className={styles.defaultAvatar}>
            <PersonFigure size={12} state={trustState === 'verified' ? 'in' : 'counted'} />
          </div>
        )}
      </div>
      <div className={styles.memberInfo}>
        <div className={styles.nameRow}>
          <UserIdentity
            name={displayName}
            personId={publicKey}
            countryCode={profile?.country}
            trustState={trustState}
            size="sm"
          />
          {isYou && <Badge tone="primary" size="sm">{t('members.you', 'You')}</Badge>}
          {showApproveButton && (
            isApproved ? (
              <Button variant="primary" size="sm" disabled>
                {t('members.approved', 'Approved')}
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={onApprove}>
                {t('members.approve', 'Approve')}
              </Button>
            )
          )}
        </div>
        <div className={styles.publicKey} title={publicKey}>{shortId(publicKey)}</div>
      </div>
    </li>
  );
};

interface MembersProps {
  communityId: string;
  /** Copies the join details for someone a member wants to invite (the community menu's own action). */
  onShareInvite?: () => void;
}

const Members: React.FC<MembersProps> = ({ communityId, onShareInvite }) => {
  const t = useT();
  const tn = useTn();
  const { communityMembers, communityTasks, communityNominates, profiles } = useAppSelector((state) => state.communities);
  const { publicKey, serverUrl } = useAppSelector((state) => state.user);
  const trust = useCommunityTrust(communityId);
  const allMembers: string[] = Array.isArray(communityMembers[communityId]) ? communityMembers[communityId] : [];
  const tasks: Record<string, boolean> = communityTasks[communityId] || {};
  const taskAgents: string[] = Object.keys(tasks);
  const nominates: string[] = Array.isArray(communityNominates[communityId]) ? communityNominates[communityId] : [];
  const [isJoining, setIsJoining] = useState(false);
  const { showAlert, alertElement } = useAlert();

  const members: string[] = allMembers.filter(member => !taskAgents.includes(member));

  const [approvalDialog, setApprovalDialog] = useState<{
    isOpen: boolean;
    agentPublicKey: string;
    agentName: string;
    agentProfileImage?: string;
  }>({
    isOpen: false,
    agentPublicKey: '',
    agentName: '',
    agentProfileImage: undefined
  });

  const handleApproveClick = (agentId: string) => {
    const profile = profiles[agentId];
    const fullName = displayNameFor(profile);
    const displayName = fullName || t('members.unknown', 'Member without a name');
    const profileImage = profile?.userPhoto;

    setApprovalDialog({
      isOpen: true,
      agentPublicKey: agentId,
      agentName: displayName,
      agentProfileImage: profileImage
    });
  };

  const handleCloseDialog = () => {
    setApprovalDialog({
      isOpen: false,
      agentPublicKey: '',
      agentName: '',
      agentProfileImage: undefined
    });
  };

  const sameId = (a: string, b: string | null | undefined) => !!b && a.toLowerCase() === b.toLowerCase();
  const allPeople = [
    ...taskAgents.map(agentId => ({
      publicKey: agentId,
      profile: profiles[agentId],
      showApproveButton: true,
      isApproved: tasks[agentId],
      onApprove: () => handleApproveClick(agentId),
      trustState: trust.trustOf(agentId),
      vouchCount: trust.vouchCountOf(agentId)
    })),
    ...members.map(pk => ({
      publicKey: pk,
      profile: profiles[pk],
      showApproveButton: false,
      isApproved: false,
      onApprove: undefined,
      trustState: trust.trustOf(pk),
      vouchCount: trust.vouchCountOf(pk)
    }))
  // The signed-in member's own row comes first; the others keep their order.
  ].sort((a, b) => Number(sameId(b.publicKey, publicKey)) - Number(sameId(a.publicKey, publicKey)));

  const currentUserInList = publicKey && (
    allMembers.includes(publicKey) ||
    nominates.includes(publicKey)
  );

  // A members-only community takes in only people a member let in: its members get a link for a
  // group and the list of who waits. An open one refuses nobody, so it shows neither.
  const [membersOnly, setMembersOnly] = useState('');
  useEffect(() => {
    let current = true;
    communityAccess(communityId).then(
      (access) => current && setMembersOnly(access.membersOnly ? communityId : ''),
      // A community that does not answer shows neither; the page's own reads report the trouble.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [communityId]);
  // The pilot build invites people to a round, on the round's own page.
  const letsPeopleIn = !isPilot && !!currentUserInList && membersOnly === communityId;

  const joinRequestResponseRef = useRef<unknown>(null);
  const contractWriteListenerRef = useRef<((event: BlockchainEvent) => void) | null>(null);

  const cleanupJoinListener = useCallback(() => {
    if (contractWriteListenerRef.current) {
      eventStreamService.removeEventListener('contract_write', contractWriteListenerRef.current);
      contractWriteListenerRef.current = null;
    }
    joinRequestResponseRef.current = null;
    setIsJoining(false);
  }, [setIsJoining]);

  useEffect(() => {
    return () => {
      cleanupJoinListener();
    };
  }, [cleanupJoinListener]);

  const handleJoinCommunity = async () => {
    if (!serverUrl || !publicKey || !communityId) return;

    setIsJoining(true);

    const handleContractWrite = (event: BlockchainEvent) => {
      if (event.contract === communityId && joinRequestResponseRef.current) {
        if (event.request === joinRequestResponseRef.current) {
          if (event.reply === false) {
            void showAlert(
              t('members.tooManyNominates', 'Too many people are waiting to join this community. Try again later.'),
              { title: t('members.joinErrorTitle', "Couldn't join") },
            );
          }
          cleanupJoinListener();
        }
      }
    };

    contractWriteListenerRef.current = handleContractWrite;
    eventStreamService.addEventListener('contract_write', handleContractWrite);

    try {
      const response = await requestJoin(serverUrl, publicKey, communityId);
      joinRequestResponseRef.current = response;
    } catch (error) {
      console.error('Failed to join community:', error);
      void showAlert(
        t('members.joinFailed', 'You have not joined yet: something went wrong. Try again.'),
        { title: t('members.joinErrorTitle', "Couldn't join") },
      );
      cleanupJoinListener();
    }
  };

  return (
    <>
      <div className={styles.container}>
        {/* Title + intro render in the AppHeader title block (S23); only the live
            member count stays in content. */}
        <div className={styles.head}>
          <PeopleCount total={allMembers.length} solid={allMembers.length} size={12} />
          <p className={styles.memberCount}>{tn('council.b.members.count', allMembers.length, { one: '{n} member.', other: '{n} members.' })}</p>
          <VoteRuleNote communityId={communityId} className={styles.memberCount} />
        </div>

        {!isPilot && currentUserInList && onShareInvite && (
          <div className={styles.inviteRow}>
            <Button variant="primary" leftIcon={<Share2 size={16} aria-hidden />} onClick={onShareInvite}>
              {t('members.shareInvite', 'Share an invitation')}
            </Button>
          </div>
        )}

        {letsPeopleIn && (
          <>
            <GroupLink key={`link-${communityId}`} communityId={communityId} />
            <WaitingList key={`waiting-${communityId}`} communityId={communityId} />
          </>
        )}

        {currentUserInList && <LetIn communityId={communityId} members={allMembers} />}

        {!currentUserInList && publicKey && (
          <div className={styles.joinSection}>
            <Button variant="primary" loading={isJoining} onClick={handleJoinCommunity}>
              {t('members.join', 'Join')}
            </Button>
          </div>
        )}

        {allPeople.length === 0 ? (
          <EmptyState icon={<Users size={32} aria-hidden />} title={t('members.empty', 'No members found.')} />
        ) : (
          <ul className={styles.list}>
            {allPeople.map((person) => (
              <MemberItem
                key={person.publicKey}
                publicKey={person.publicKey}
                profile={person.profile}
                showApproveButton={person.showApproveButton}
                isApproved={person.isApproved}
                onApprove={person.onApprove}
                trustState={person.trustState}
                vouchCount={person.vouchCount}
                isYou={sameId(person.publicKey, publicKey)}
              />
            ))}
          </ul>
        )}
      </div>

      <ApprovalDialog
        isOpen={approvalDialog.isOpen}
        onClose={handleCloseDialog}
        agentPublicKey={approvalDialog.agentPublicKey}
        agentName={approvalDialog.agentName}
        agentProfileImage={approvalDialog.agentProfileImage}
        communityId={communityId}
      />

      {alertElement}
    </>
  );
};

export default Members;
