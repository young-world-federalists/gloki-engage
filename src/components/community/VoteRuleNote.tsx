import React, { useEffect, useState } from 'react';
import { useI18n } from '../../i18n';
import { isPilot } from '../../appMode';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { useCommunityKind, useMemberList } from '../../hooks/useVoters';
import { getCommunityDetails } from '../../services/contracts/glokiEngageCommunity';
import { isDemoDataMode } from '../../services/dataMode';
import { MEMBERS_VOTE_FROM } from '../../services/pathway/decisions';
import { VOTERS, msgText } from '../../services/pathway/progressMessages';
import { sinceMembersVote } from '../../services/pathway/voters';

interface VoteRuleNoteProps {
  communityId: string;
  className?: string;
}

/**
 * Who can vote in this community (council plan, December 2026, decision 1), with its numbers when
 * they are known. Nothing while the community's kind, or for a members-only one its age, is not
 * known; nothing on a demo page, nor in the pilot, whose rounds have a rule of their own.
 */
const VoteRuleNote: React.FC<VoteRuleNoteProps> = ({ communityId, className }) => {
  const off = isPilot || isDemoDataMode();
  const { kind } = useCommunityKind(off ? undefined : communityId);
  if (off || typeof kind !== 'boolean') return null;
  return kind ? <MembersRule communityId={communityId} className={className} /> : <OpenRule communityId={communityId} className={className} />;
};

const MembersRule: React.FC<VoteRuleNoteProps> = ({ communityId, className }) => {
  const { t, tn, locale } = useI18n();
  const { members } = useMemberList(communityId);
  const [now] = useState(() => new Date().toISOString());
  const [created, setCreated] = useState<{ id: string; at: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    getCommunityDetails({ contractId: communityId }).then(
      (d) => { if (!cancelled && d) setCreated({ id: communityId, at: d.createdAt ?? 0 }); },
      (err: unknown) => console.error('[VoteRuleNote] the community could not be read:', err),
    );
    return () => { cancelled = true; };
  }, [communityId]);
  if (created?.id !== communityId || !sinceMembersVote(now)) return null;
  // Not known when it was created: it may hold issues from before.
  const earlier = !(created.at >= Date.parse(MEMBERS_VOTE_FROM));
  return (
    <p className={className}>
      {msgText(t, tn, VOTERS.ruleMembers())}
      {members && <> {tn('council.a.membersToday', members.length, { one: '{n} member today.', other: '{n} members today.' }, { n: members.length })}</>}
      {earlier && (
        <> {t('council.a.ruleEarlier', 'Issues raised before {date} keep the earlier rule: verified members only.', {
          date: new Date(MEMBERS_VOTE_FROM).toLocaleString(locale, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        })}</>
      )}
    </p>
  );
};

const OpenRule: React.FC<VoteRuleNoteProps> = ({ communityId, className }) => {
  const { t, tn } = useI18n();
  const { members } = useMemberList(communityId);
  const { trustOf, trustKnown } = useCommunityTrust(communityId);
  // Every member is asked about, and the count waits for every answer.
  const known = !!members && members.length > 0 && members.map((m) => trustKnown(m)).every(Boolean);
  const verified = known ? members.filter((m) => trustOf(m) === 'verified').length : 0;
  return (
    <p className={className}>
      {msgText(t, tn, VOTERS.ruleOpen())}
      {known && (
        <> {tn('council.a.verifiedToday', members.length, {
          one: '{k} of the {n} member is verified.',
          other: '{k} of the {n} members are verified.',
        }, { k: verified, n: members.length })}</>
      )}
    </p>
  );
};

export default VoteRuleNote;
