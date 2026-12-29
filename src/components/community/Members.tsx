import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppSelector } from '../../store/hooks';
import type { IProfile } from '../../services/interfaces';
import ApprovalDialog from './dialogs/ApprovalDialog';
import { useAlert } from '../shared/useAlert';
import styles from './Members.module.scss';
import { requestJoin } from '../../services/contracts/community';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { useMemberList } from '../../hooks/useVoters';
import { Users, Share2 } from 'lucide-react';
import { UserIdentity, Button, EmptyState, ErrorState, Badge, PeopleCount, PersonFigure } from '../shared';
import { SmartImage } from '../shared/connectivity';
import { displayNameFor } from '../../utils/displayName';
import type { TrustState } from '../../services/trustModel';
import { useT, useTn } from '../../i18n';
import { communityAccess, communityEdition, joinCommunity } from '../../services/contracts/glokiEngageCommunity';
import { isDemoDataMode } from '../../services/dataMode';
import { reportError } from '../../services/errorText';
import LetIn from './LetIn';
import GroupLink from './GroupLink';
import WaitingList from './WaitingList';
import VoteRuleNote from './VoteRuleNote';
import { isPilot } from '../../appMode';
import { pendingInvite, rememberInvite } from '../../utils/inviteMessage';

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
  const { membersLoading, communityTasks, communityNominates, profiles } = useAppSelector((state) => state.communities);
  const navigate = useNavigate();
  const { publicKey, serverUrl, contracts, digitalAgentContractId, digitalAgentProfile, digitalAgentProfileChecked } =
    useAppSelector((state) => state.user);
  const communityName = useAppSelector((state) => state.communities.communityProperties[communityId]?.name);
  // The page's data layer, read while rendering.
  const demo = isDemoDataMode();
  // null until the list was read: that is not an empty community, and says nothing of who is in it.
  const { members: listed, state: listState, reload } = useMemberList(communityId);
  const trust = useCommunityTrust(communityId);
  const allMembers: string[] = listed ?? [];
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

  // Someone whose join was cut short: their node holds the community, and its member list does not
  // name them. A guest is not that far: opening their invitation again finishes it.
  const canJoin = !currentUserInList && !!publicKey && contracts.find((c) => c.id === communityId)?.role !== 'guest';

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

  const handleJoinCommunity = async () => {
    if (!serverUrl || !publicKey || !communityId) return;

    // The name first, as on the join page: the member list would show none. The welcome steps lead
    // to the invitation kept here, and the join page finishes the join. The one that brought them
    // here is kept as it is, with its key; without one, their own node stands for the member's.
    if (!demo && !digitalAgentProfile) {
      try {
        if (pendingInvite()?.contract.toLowerCase() !== communityId.toLowerCase()) {
          rememberInvite({
            server: serverUrl, agent: publicKey, contract: communityId, name: String(communityName ?? ''),
            by: '', door: '', edition: await communityEdition(communityId), key: '',
          });
        }
      } catch (error) {
        reportError('Members.join', error); // the welcome steps still come first; the person opens the community again
      }
      navigate('/welcome');
      return;
    }

    setIsJoining(true);
    try {
      if (demo) {
        await requestJoin(serverUrl, publicKey, communityId);
      } else {
        await joinCommunity({
          contractId: communityId,
          // Used only to join a community the person's node does not hold; communityEdition fails for one.
          host: { server: serverUrl, agent: publicKey },
          serverUrl,
          profile: digitalAgentContractId || '',
          edition: await communityEdition(communityId),
        });
      }
      await reload();
    } catch (error) {
      reportError('Members.join', error);
      void showAlert(
        t('members.joinFailed', 'You have not joined yet: something went wrong. Try again.'),
        { title: t('members.joinErrorTitle', "Couldn't join") },
      );
    } finally {
      setIsJoining(false);
    }
  };

  if (!listed) {
    return (
      <div className={styles.container}>
        {listState === 'loading' || membersLoading[communityId] ? (
          <p className={styles.memberCount} role="status">{t('common.loading', 'Loading…')}</p>
        ) : (
          <ErrorState
            message={t('members.loadFailed', 'The member list did not load. Check your connection and try again.')}
            onRetry={() => void reload()}
          />
        )}
      </div>
    );
  }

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

        {currentUserInList && <LetIn key={`letin-${communityId}`} communityId={communityId} members={allMembers} />}

        {canJoin && (
          <div className={styles.joinSection}>
            <Button variant="primary" loading={isJoining} disabled={!demo && !digitalAgentProfileChecked} onClick={handleJoinCommunity}>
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
