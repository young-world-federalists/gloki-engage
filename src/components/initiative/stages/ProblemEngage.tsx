import React from 'react';
import ErrorBoundary from '../../shared/ErrorBoundary';
import ProblemVoteFlow from '../../collaboration/flows/voting/ProblemVoteFlow';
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
}) => {
  const t = useT();

  return (
    <div className={styles.engage}>
      <StageGate communityId={communityId} stage="problem">
        <ErrorBoundary fallbackMessage={t('problems.voteError', 'The vote on this problem did not load. This error does not change what you saved before.')}>
          <ProblemVoteFlow
            instanceId={`${initiativeId}_problem_vote`}
            communityMemberCount={communityMemberCount}
            parentContractId={initiativeId}
            stageKey="problemVoteContractId"
            communityId={communityId}
            closed={closed}
          />
        </ErrorBoundary>
      </StageGate>
    </div>
  );
};

export default ProblemEngage;
