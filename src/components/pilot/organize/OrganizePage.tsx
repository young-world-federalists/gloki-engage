import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { listMembers } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useLoad } from '../shared';
import InvitePeople from './InvitePeople';
import LetIn from './LetIn';
import MembersSection from './MembersSection';
import OpenBallots from './OpenBallots';
import { Published, PublishResult } from './PublishResult';
import ReminderKit from './ReminderKit';
import ResearchNote from './ResearchNote';
import SettingsSection from './SettingsSection';
import { usePassed } from './usePassed';
import { Counting, VotingOpen } from './VotingNow';

/**
 * `…/organize`: letting people in and inviting them, for every member; running
 * the round, for the organizer. Once writing has ended, the round's next step
 * comes before everything else.
 */
const OrganizePage: React.FC = () => {
  const { ref, round, phase, isOrganizer } = useRound();
  const members = useLoad(() => listMembers(ref), [ref, round]);
  const writingEnded = usePassed(Date.parse(round.settings.joinBy));

  // Someone who tapped a request link came for that.
  const asked = useSearchParams()[0].has('letIn');

  const letIn = <LetIn members={members.data} />;
  const invitePeople = <InvitePeople members={members} />;
  if (!isOrganizer) return <>{letIn}{invitePeople}</>;

  const step = round.record ? <Published record={round.record} />
    : phase === 'writing' ? <OpenBallots members={members} />
      : phase === 'voting' ? <VotingOpen />
        : phase === 'counting' ? <Counting />
          : <PublishResult members={members} />;
  const stepFirst = phase !== 'writing' || writingEnded;

  return (
    <>
      {asked && letIn}
      {stepFirst && step}
      {!asked && letIn}
      {invitePeople}
      <MembersSection members={members} />
      <SettingsSection />
      <ReminderKit />
      {!stepFirst && step}
      <ResearchNote />
    </>
  );
};

export default OrganizePage;
