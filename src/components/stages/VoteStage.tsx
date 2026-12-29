import React from 'react';
import ErrorBoundary from '../shared/ErrorBoundary';
import QVFlow from '../collaboration/flows/voting/QVFlow';
import type { BoxFacts } from '../initiative/nowNext';

interface VoteStageProps {
  /** The initiative contract id — used as the shared parent contract. */
  initiativeId: string;
  /** Active community member count — denominator for the turnout footer. */
  communityMemberCount?: number;
  /** Hosting community: lets the issue's authors set up a secret vote for its members. */
  communityId?: string;
  /** A secret vote's numbers as the ballot reads them, for the issue page's box. */
  onSecretFacts?: (facts: BoxFacts | null) => void;
  /** Demo pages only: after the reader's open ballot went in. */
  onDemoWrote?: () => void;
  /** Whether the reader's open ballot holds hearts that were not sent (QVFlow). */
  onUnsentHearts?: (unsent: boolean) => void;
}

/**
 * Stage 4 — Vote. Owned by Lane E (`src/components/stages/VoteStage.*`).
 * Renders the quadratic-voting credit-allocation flow (shared by feed + dashboard).
 */
const VoteStage: React.FC<VoteStageProps> = ({ initiativeId, communityMemberCount, communityId, onSecretFacts, onDemoWrote, onUnsentHearts }) => (
  <ErrorBoundary fallbackMessage="Voting encountered an error.">
    <QVFlow
      instanceId={`${initiativeId}_vote`}
      collaborationId={initiativeId}
      collaborationType="initiative"
      parentContractId={initiativeId}
      stageKey="voteContractId"
      communityMemberCount={communityMemberCount}
      communityId={communityId}
      onSecretFacts={onSecretFacts}
      onDemoWrote={onDemoWrote}
      onUnsentHearts={onUnsentHearts}
    />
  </ErrorBoundary>
);

export default VoteStage;
