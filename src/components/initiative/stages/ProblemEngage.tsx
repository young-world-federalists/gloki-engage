import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import ErrorBoundary from '../../shared/ErrorBoundary';
import ProblemVoteFlow, { type ProblemAnswer } from '../../collaboration/flows/voting/ProblemVoteFlow';
import StageGate from '../../community/StageGate';
import { Button } from '../../shared';
import { useAppSelector } from '../../../store/hooks';
import { useDemoLink } from '../../../hooks/useDemoMode';
import { useIssueMoverDetail } from '../../../hooks/useIssueMovers';
import { isDemoDataMode } from '../../../services/dataMode';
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
  /** A short issue: its own words and rule (see {@link ProblemVoteFlow}). */
  short?: { starterId: string } | null;
  /** After each of the reader's own answers that went through. */
  onWrote?: () => void;
  /** "Ask others to second it", given how many more seconds it needs (ProblemVoteFlow says when). */
  askOthers?: (missing: number) => React.ReactNode;
}

/**
 * The Problem step's answers: "Is this a shared problem?" ({@link ProblemVoteFlow},
 * gated by {@link StageGate}), who seconded it and the rule with its numbers.
 * Flush, no card in a card. The issue's own facts are {@link IssueFacts}. On a
 * demo page, while the step is open, it also offers a private suggestion to
 * the author (`…/suggest`); real pages do not (docs/DEMO_MODE.md).
 */
const ProblemEngage: React.FC<ProblemEngageProps> = ({
  initiativeId,
  communityId,
  communityMemberCount,
  closed = false,
  answerInBox,
  onAnswer,
  onWrote,
  askOthers,
  short,
}) => {
  const t = useT();
  const navigate = useNavigate();
  const demoLink = useDemoLink();
  const { initiativeHostServer = '', initiativeHostAgent = '' } = useParams();
  // The issue's shared roles read: who the suggestion goes to.
  const author = useIssueMoverDetail(initiativeId).roles?.author;
  const me = useAppSelector((s) => s.user.publicKey);
  const suggest = () => {
    const base = `/initiative/${encodeURIComponent(initiativeHostServer)}/${encodeURIComponent(initiativeHostAgent)}/${communityId}/${initiativeId}`;
    navigate(demoLink(`${base}/suggest`), { state: { authorKey: author } });
  };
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
        askOthers={askOthers}
        short={short}
      />
    </ErrorBoundary>
  );

  // A closed step only shows who seconded it: anyone who can read the issue may read that.
  return (
    <div className={styles.engage}>
      {closed ? flow : <StageGate communityId={communityId} stage="problem">{flow}</StageGate>}
      {/* Not to oneself, so not before the author is known. */}
      {!closed && isDemoDataMode() && author && author.toLowerCase() !== me?.toLowerCase() && (
        <Button size="sm" variant="secondary" className={styles.suggest} onClick={suggest}>
          {t('pathway.problem.suggest', 'Send the author a suggestion')}
        </Button>
      )}
    </div>
  );
};

export default ProblemEngage;
