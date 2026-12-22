import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MessageSquare, AlertTriangle } from 'lucide-react';
import { useAppSelector, useAppDispatch } from '../../store/hooks';
import { fetchCommunityMembers, fetchCommunityProperties, fetchGlokiEngageCommunityDetails } from '../../store/slices/communitiesSlice';
import { useT } from '../../i18n';
import { Button, ContextCard } from '../shared';
import AppHeader from '../AppHeader';
import ErrorBoundary from '../shared/ErrorBoundary';
import { useFlowContract } from './flows/shared/useFlowContract';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import ThreadedDiscussion from './flows/discussion/ThreadedDiscussion';
import StageAdvanceBar from './StageAdvanceBar';
import { useContractSync } from './flows/shared/useContractSync';
import { useLoadWhenReady } from '../../hooks/useLoadWhenReady';
import { contractRead } from '../../services/api';
import { isDemoDataMode } from '../../services/dataMode';
import type { IMethod } from '../../services/interfaces';
import type { PipelineStage } from '../../types/initiative';
import { STATUS_META, statusAccessibleName } from '../../utils/discussionStatus';
import type { DiscussionStatus } from '../../utils/discussionStatus';
import cs from '../../pages/Container.module.scss';
import styles from './DiscussionStageView.module.scss';

interface DiscussionStageViewProps {
  title: string;
  /** The problem/initiative summary shown as the ContextCard body (the item under discussion). */
  description?: string;
  communityId: string;
  initiativeId: string;
}

/**
 * The dedicated, full-screen co-authoring space (navigated from the dashboard).
 * One co-owned statement + ranked, country-tagged positions + anchored
 * discussion, all seam-backed through a shared discussion sub-contract of the
 * initiative, all one person, one vote. Viewing is always visible; actions gate
 * on the community's per-stage trust rule.
 */
const DiscussionStageView: React.FC<DiscussionStageViewProps> = ({ title, description, communityId, initiativeId }) => {
  const navigate = useNavigate();
  const t = useT();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const communityProps = useAppSelector((s) => s.communities.communityProperties[communityId]);
  // The community's name: its details once read, else the name on the person's own list of
  // communities (a real community's contract carries it). Empty until then: never an id on screen.
  const listedName = useAppSelector((s) => s.user.contracts?.find((c) => c.id === communityId)?.name);
  const communityName: string = String(communityProps?.name || listedName || '');
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);

  // Direct/deep-link to this route doesn't pass through the community loader, so
  // pull members + details here (members gate the trust rule + the participation
  // meter denominator; details carry the community name for the header's caption).
  // A real community answers `get_details`; only a demo one has `get_properties` (asking a
  // real one that failed, and the header never got the name after a reload).
  useEffect(() => {
    if (!serverUrl || !publicKey || !communityId) return;
    const args = { serverUrl, publicKey, contractId: communityId };
    if (!members) dispatch(fetchCommunityMembers(args));
    if (!communityProps) dispatch(isDemoDataMode() ? fetchCommunityProperties(args) : fetchGlokiEngageCommunityDetails(args));
  }, [serverUrl, publicKey, communityId, members, communityProps, dispatch]);

  const { contractId, isReady, isDeploying, hasError, errorMessage, statusMessage, retry } = useFlowContract(
    `discussion-${initiativeId}`,
    'discussion',
    'discussion_contract.py',
    '',
    initiativeId,
    'discussionContractId',
  );

  const { canCurrentUserParticipate, ruleFor } = useCommunityTrust(communityId);
  const canParticipate = canCurrentUserParticipate('discussion');

  // The issue's own stage: the move control below belongs to Causes only, so an
  // issue that has moved on offers nothing from here.
  const { initiativeHostServer = '', initiativeHostAgent = '' } = useParams();
  const [stage, setStage] = useState<PipelineStage | null>(null);
  const readStage = useCallback(async () => {
    if (!serverUrl || !publicKey) return;
    try {
      const value = await contractRead({
        serverUrl, publicKey, contractId: initiativeId,
        method: { name: 'get_stage', values: {} } as IMethod,
      });
      if (typeof value === 'string') setStage(value as PipelineStage);
    } catch (err) {
      console.error('[DiscussionStageView] Failed to read the stage:', err);
    }
  }, [serverUrl, publicKey, initiativeId]);
  useLoadWhenReady(readStage);
  useContractSync(initiativeId, readStage);

  // The causes-status word under the title is shown in demo mode only.
  const [status, setStatus] = useState<DiscussionStatus | null>(null);
  const statusWord = status ? t(STATUS_META[status.key].labelKey, STATUS_META[status.key].labelDefault) : undefined;
  const section = t('header.section.discussion', 'Causes');

  return (
    <div className={cs.container}>
      {/* The discussed item is the headline (S23): h1 = the issue's title,
          with "Causes · community" in the caption under it. */}
      <AppHeader
        showBack
        onBack={() => navigate(-1)}
        title={title}
        caption={communityName ? <>{section} · <Link to={`/community/${communityId}`}>{communityName}</Link></> : section}
        subtitle={status ? (
          <>
            {statusWord}
            <span className={styles.srOnly}>: {statusAccessibleName(t, status, communityName)}</span>
          </>
        ) : undefined}
      />
      <main id="main" tabIndex={-1} className={cs.content}>
        <div className={styles.main}>
          {/* The item under discussion stays visible (§5 rule 11). Body-only:
              the h1 already carries the initiative title (S23), so passing the
              title here too would double it. */}
          <ContextCard body={description} ariaLabel={t('pathway.issue.problemAria', 'The problem')} />
          <p className={styles.explainer}>
            {t(
              'pathway.causes.rule',
              'A cause moves up when someone agrees with it and down when someone disagrees. Each new solution must answer one of the top 5.',
            )}
          </p>
          {stage === 'discussion' && (
            <StageAdvanceBar
              initiativeId={initiativeId}
              communityId={communityId}
              stage="discussion"
              hostServer={initiativeHostServer}
              hostAgent={initiativeHostAgent}
              onAdvanced={setStage}
            />
          )}
          <ErrorBoundary fallbackMessage={t('deliberation.error', 'The causes did not load. This error does not change what you saved before.')}>
            {hasError ? (
              <div className={`${styles.status} ${styles.statusError}`}>
                <AlertTriangle size={36} aria-hidden />
                <p>{errorMessage}</p>
                <Button variant="secondary" onClick={retry}>
                  {t('deliberation.retry', 'Try again')}
                </Button>
              </div>
            ) : !isReady ? (
              <div className={styles.status}>
                <MessageSquare size={36} aria-hidden />
                <p>{statusMessage || (isDeploying ? t('deliberation.settingUp', 'Setting up the discussion…') : t('pathway.issue.loading', 'Loading the issue…'))}</p>
              </div>
            ) : (
              <ThreadedDiscussion
                contractId={contractId!}
                communityId={communityId}
                canParticipate={canParticipate}
                causesPage={{ rule: ruleFor('discussion') }}
                onStatus={isDemoDataMode() ? setStatus : undefined}
              />
            )}
          </ErrorBoundary>
        </div>
      </main>
    </div>
  );
};

export default DiscussionStageView;
