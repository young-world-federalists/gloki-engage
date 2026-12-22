import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { Banner, Button } from '../shared';
import { useT } from '../../i18n';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { setInitiativeStage } from '../../store/slices/communitiesSlice';
import { contractWrite } from '../../services/api';
import { getInitiativeRoles, isAuthorOrCoAuthor, type InitiativeRoles } from '../../services/initiativeRoles';
import { SECRET_VOTE_NOT_COUNTED } from '../../services/contracts/secretBallot';
import { secretVoteOffered } from '../../services/secretVote';
import { fetchVoteSummary } from './flows/shared/stageMetrics';
import type { IMethod } from '../../services/interfaces';
import type { PipelineStage } from '../../types/initiative';
import styles from './StageAdvanceBar.module.scss';

// Canonical pipeline order — drives nextStage. (Mirrors InitiativeStagePanel /
// InitiativeDashboard.)
const PIPELINE_ORDER: PipelineStage[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];
const STAGE_LABEL: Record<PipelineStage, string> = {
  problem: 'Problem',
  discussion: 'Causes',
  proposals: 'Solutions',
  vote: 'Vote',
  mandate: 'Mandate',
};

interface StageAdvanceBarProps {
  initiativeId: string;
  communityId: string;
  stage: PipelineStage;
  hostServer: string;
  hostAgent: string;
  /** Whether this stage's advance threshold is met (the parent owns per-stage readiness). */
  ready?: boolean;
  /** Shown when `ready` is false (e.g. "3 more upvotes needed"). */
  notReadyReason?: string;
  /** Fired after a successful advance, so the parent can refresh local stage state. */
  onAdvanced?: (next: PipelineStage) => void;
}

/**
 * The author/co-author **advance** control + the merged-into banner, extracted
 * so the new card path can preserve them (they previously lived only inside
 * `InitiativeStagePanel`). Self-contained: fetches the initiative's roles, words
 * the confirm step, and writes `set_stage` through the `api.ts` seam. Renders
 * nothing for non-authors with no merge to surface. Per-stage readiness is
 * injected (`ready`/`notReadyReason`) so this stays stage-agnostic.
 */
const StageAdvanceBar: React.FC<StageAdvanceBarProps> = ({
  initiativeId,
  communityId,
  stage,
  hostServer,
  hostAgent,
  ready = true,
  notReadyReason,
  onAdvanced,
}) => {
  const t = useT();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);

  const [roles, setRoles] = useState<InitiativeRoles | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [confirmAdvance, setConfirmAdvance] = useState(false);
  const [advanceError, setAdvanceError] = useState<string | null>(null);
  // Ending a vote is for good, and a tie or an empty vote then has no winner: say so while the author can still wait.
  const [noWinner, setNoWinner] = useState<'tied' | 'empty' | null>(null);

  useEffect(() => {
    if (!serverUrl || !publicKey || !initiativeId) return;
    let cancelled = false;
    getInitiativeRoles(serverUrl, publicKey, initiativeId).then((r) => {
      if (!cancelled) setRoles(r);
    });
    return () => {
      cancelled = true;
    };
  }, [serverUrl, publicKey, initiativeId]);

  const currentStageIndex = PIPELINE_ORDER.indexOf(stage);
  const nextStage = currentStageIndex >= 0 && currentStageIndex < PIPELINE_ORDER.length - 1
    ? PIPELINE_ORDER[currentStageIndex + 1]
    : null;
  const stageLabel = (s: PipelineStage) => t(`stage.${s}`, STAGE_LABEL[s]);

  const handleAdvance = async () => {
    if (!nextStage || !serverUrl || !publicKey || advancing) return;
    if (!ready) return;
    if (!confirmAdvance) {
      setConfirmAdvance(true);
      if (nextStage === 'mandate') {
        setNoWinner(null);
        void fetchVoteSummary(serverUrl, publicKey, initiativeId).then((v) => setNoWinner(!v ? null : v.tied.length > 1 ? 'tied' : v.voters === 0 ? 'empty' : null));
      }
      return;
    }
    setAdvancing(true);
    setConfirmAdvance(false);
    setAdvanceError(null);
    try {
      await contractWrite({
        serverUrl,
        publicKey,
        contractId: initiativeId,
        method: { name: 'set_stage', values: { stage: nextStage } } as IMethod,
      });
      // Keep Communities mandate counts fresh in this tab without a refetch.
      dispatch(setInitiativeStage({ initiativeId, stage: nextStage }));
      onAdvanced?.(nextStage);
    } catch (err) {
      console.error('[StageAdvanceBar] set_stage failed:', err);
      setAdvanceError(err instanceof Error && err.name === SECRET_VOTE_NOT_COUNTED
        ? t('dashboard.advance.secretVoteOpen', 'This is a secret vote and the result is not out yet. The issue can move on once the votes are counted.')
        : t('dashboard.advance.failed', "We could not confirm that the issue moved on. Reload the page to check before you try again."));
    } finally {
      setAdvancing(false);
    }
  };

  const merged = roles?.status === 'merged_into' && roles.mergedInto;
  const canAdvance = nextStage && roles && isAuthorOrCoAuthor(roles, publicKey);

  if (!merged && !canAdvance) return null;

  return (
    <>
      {merged && (
        <Banner
          tone="warning"
          title={t('dashboard.merged.title', 'This issue was merged into another one')}
          className={styles.absorbedBanner}
          action={
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                navigate(
                  `/initiative/${encodeURIComponent(hostServer)}/${encodeURIComponent(hostAgent)}/${communityId}/${roles!.mergedInto}`,
                )
              }
            >
              {t('dashboard.merged.cta', 'Go to that issue')}
            </Button>
          }
        >
          {t('dashboard.merged.body', 'The conversation carries on there.')}
        </Banner>
      )}

      {canAdvance && (
        <div className={styles.advanceBar}>
          <p className={styles.forAuthor}>{t('dashboard.advance.forAuthor', 'For the authors')}</p>
          {!ready && notReadyReason && (
            <div className={styles.advanceWarning}>
              <AlertTriangle size={14} />
              <span>{notReadyReason}</span>
            </div>
          )}
          {advanceError && (
            <div className={styles.advanceWarning} role="alert">
              <AlertTriangle size={14} />
              <span>{advanceError}</span>
            </div>
          )}
          {confirmAdvance ? (
            <div className={styles.confirmRow}>
              <span className={styles.confirmText}>
                {t('dashboard.advance.confirm', 'Move to {stage}?', { stage: stageLabel(nextStage!) })}
              </span>
              {/* What the move does, then that it is for good (22 Dec 2026). The button names the act. */}
              <span className={styles.effect}>
                {nextStage === 'proposals' && <>{t('dashboard.advance.effect.proposals', 'Members can now propose solutions.')} </>}
                {nextStage === 'vote' && <>{t('dashboard.advance.effect.vote', 'Voting starts at once, and anyone who can read this issue can see who voted for what.')} </>}
                {nextStage === 'vote' && secretVoteOffered() && <>{t('dashboard.advance.effect.voteSecret', 'To make it secret, set that up before anyone votes.')} </>}
                {nextStage === 'mandate' && <>{t('dashboard.advance.effect.mandate', 'Voting ends now. Nobody can vote after this.')} </>}
                {nextStage === 'mandate' && noWinner === 'empty' && <strong>{t('dashboard.advance.effect.empty', 'No votes have been counted yet. If you end it now, no solution wins.')} </strong>}
                {nextStage === 'mandate' && noWinner === 'tied' && <strong>{t('dashboard.advance.effect.tied', 'The vote is tied. If you end it now, no solution wins.')} </strong>}
                <strong>{t('dashboard.advance.noReturn', 'You cannot go back.')}</strong>
              </span>
              <button className={styles.confirmYes} onClick={handleAdvance} disabled={advancing}>
                {advancing ? t('dashboard.advance.moving', 'Moving...') : t('dashboard.advance.move', 'Move to {stage}', { stage: stageLabel(nextStage!) })}
              </button>
              <button className={styles.confirmNo} onClick={() => setConfirmAdvance(false)}>
                {t('common.cancel', 'Cancel')}
              </button>
            </div>
          ) : (
            <button
              className={`${styles.advanceButton} ${!ready ? styles.advanceButtonWarn : ''}`}
              onClick={handleAdvance}
              disabled={advancing || !ready}
            >
              {advancing
                ? t('dashboard.advance.moving', 'Moving...')
                : t('dashboard.advance.move', 'Move to {stage}', { stage: stageLabel(nextStage!) })}
            </button>
          )}
        </div>
      )}
    </>
  );
};

export default StageAdvanceBar;
