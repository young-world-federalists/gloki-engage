import React from 'react';
import { useBallotPaper } from '../../hooks/useBallotPaper';
import BallotPaperElsewhere from '../collaboration/flows/voting/BallotPaperElsewhere';

interface BallotPaperNoticeProps {
  communityId: string;
  /** Whether the signed-in person is a member of the community. */
  isMember: boolean;
  /**
   * Takes a paper when the member has none, and shows nothing. For the issue page from the
   * Vote step on: there a secret vote says for itself where the member's paper is
   * (SecretVoteNotice), and a note about papers above an open ballot read as "your vote
   * here does not count".
   */
  quiet?: boolean;
}

/**
 * Sees to the member's ballot paper for the community's secret votes: takes
 * one for this device when they have none (nothing to show), and says so when
 * theirs is kept in another browser, before a vote needs it.
 */
const BallotPaperNotice: React.FC<BallotPaperNoticeProps> = ({ communityId, isMember, quiet = false }) => {
  const { place, papers, refresh } = useBallotPaper(communityId, isMember);
  if (quiet || place !== 'elsewhere' || !papers) return null;
  return <BallotPaperElsewhere papers={papers} place={place} onChanged={refresh} />;
};

export default BallotPaperNotice;
