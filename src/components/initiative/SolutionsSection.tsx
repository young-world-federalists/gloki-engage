import React, { type ReactNode } from 'react';
import ErrorBoundary from '../shared/ErrorBoundary';
import SolutionsBoard from './stages/SolutionsBoard';
import { useT } from '../../i18n';
import type { Step } from '../../types/pathway';

interface SolutionsSectionProps {
  issueId: string;
  communityId: string;
  /** The step the issue page shows (`shownStage`). From the Vote on, the solutions are read-only. */
  stage: Step;
  /** The community's name, for the line that tells a non-member how to take part. */
  communityName?: string;
  /**
   * `<ShareMessageButton kind="askBackers" issueId communityId stage />` (W1-B): shown on the
   * reader's own solution while it needs a backer to go on the ballot.
   */
  askBackers?: ReactNode;
  /** Raise it to open "Add a solution" (the box's action). */
  openAdd?: number;
  /** After each of the reader's own writes that went through: on a demo page, read the issue again. */
  onWrote?: () => void;
  /** The issue page's answer on membership (false: a reader who has not joined; null while it is read). */
  member?: boolean | null;
  /** The reader's node holds the community: where "Join" goes. */
  holdsCommunity?: boolean;
}

/**
 * The Solutions section of the issue page (W1-D), for W2-1 to place under its
 * heading (the page's IssueSection gives the h2). Everything inside reads and
 * writes through the board: the rule and the ballot count, the solutions with
 * their backing, "Check its effects" and their details, the add sheet, the
 * pill for others' new solutions. It renders no page frame and no heading.
 */
const SolutionsSection: React.FC<SolutionsSectionProps> = ({
  issueId, communityId, stage, communityName, askBackers, openAdd, onWrote, member, holdsCommunity,
}) => {
  const t = useT();
  return (
    <ErrorBoundary fallbackMessage={t('deliberation.proposals.error', 'The solutions did not load. This error does not change what you saved before.')}>
      <SolutionsBoard
        initiativeId={issueId}
        communityId={communityId}
        communityName={communityName}
        stage={stage}
        askBackers={askBackers}
        openAdd={openAdd}
        onWrote={onWrote}
        member={member}
        holdsCommunity={holdsCommunity}
      />
    </ErrorBoundary>
  );
};

export default SolutionsSection;
