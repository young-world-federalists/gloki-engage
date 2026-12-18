import React from 'react';
import { useBallotPaper } from '../../hooks/useBallotPaper';
import BallotPaperElsewhere from '../collaboration/flows/voting/BallotPaperElsewhere';

interface BallotPaperNoticeProps {
  communityId: string;
  /** Whether the signed-in person is a member of the community. */
  isMember: boolean;
}

/**
 * Sees to the member's ballot paper for the community's secret votes: takes
 * one for this device when they have none (nothing to show), and says so when
 * theirs is kept in another browser, before a vote needs it.
 */
const BallotPaperNotice: React.FC<BallotPaperNoticeProps> = ({ communityId, isMember }) => {
  const { place, papers, refresh } = useBallotPaper(communityId, isMember);
  if (place !== 'elsewhere' || !papers) return null;
  return <BallotPaperElsewhere papers={papers} place={place} onChanged={refresh} />;
};

export default BallotPaperNotice;
