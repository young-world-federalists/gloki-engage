import React from 'react';
import ErrorBoundary from '../../shared/ErrorBoundary';
import ProblemVoteFlow, { type ProblemAnswer } from '../../collaboration/flows/voting/ProblemVoteFlow';
import StageGate from '../../community/StageGate';
import { useT } from '../../../i18n';
import styles from './ProblemEngage.module.scss';

interface ProblemEngageProps {
  /** The initiative contract id — the shared parent contract. */
  initiativeId: string;
  /** Hosting community — gates participation. */
  communityId: string;
  /** Active community member count — passed through to the vote flow's bar. */
  communityMemberCount: number;
  /** The issue has moved on from the Problem step: the answers stay readable, the buttons do nothing. */
  closed?: boolean;
  /** The issue page's box holds "Second it" and "Not for me"; they answer through `onAnswer`. */
  answerInBox?: boolean;
  onAnswer?: (answer: ProblemAnswer | null) => void;
  /** After each of the reader's own answers that went through. */
  onWrote?: () => void;
}

/**
 * The Problem step's answers: "Is this a shared problem?" ({@link ProblemVoteFlow},
 * gated by {@link StageGate}), who seconded it and the rule with its numbers.
 * Flush, no card in a card. The issue's own facts are {@link IssueFacts}; the
 * problem code (and, in the demo only, "Suggest") are the card chin's
 * ({@link ProblemChinExtras}).
 */
const ProblemEngage: React.FC<ProblemEngageProps> = ({
  initiativeId,
  communityId,
  communityMemberCount,
  closed = false,
  answerInBox,
  onAnswer,
  onWrote,
}) => {
  const t = useT();
  const flow = (
    <ErrorBoundary fallbackMessage={t('problems.voteError', 'The vote on this problem did not load. This error does not change what you saved before.')}>
      <ProblemVoteFlow
        instanceId={`${initiativeId}_problem_vote`}
        communityMemberCount={communityMemberCount}
        parentContractId={initiativeId}
        stageKey="problemVoteContractId"
        communityId={communityId}
        closed={closed}
        answerInBox={answerInBox}
        onAnswer={onAnswer}
        onWrote={onWrote}
      />
    </ErrorBoundary>
  );

  // A closed step only shows who seconded it: anyone who can read the issue may read that.
  return (
    <div className={styles.engage}>
      {closed ? flow : <StageGate communityId={communityId} stage="problem">{flow}</StageGate>}
    </div>
  );
};

export default ProblemEngage;
