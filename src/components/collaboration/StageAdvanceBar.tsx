import React, { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { Banner, Button } from '../shared';
import { useI18n, type TFunction } from '../../i18n';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { setInitiativeStage } from '../../store/slices/communitiesSlice';
import { contractRead, contractWrite } from '../../services/api';
import { resolveInitiativeStageContract } from '../../services/contracts/initiative';
import { getInitiativeRoles, isAuthorOrCoAuthor, type InitiativeRoles } from '../../services/initiativeRoles';
import { SECRET_VOTE_NOT_COUNTED } from '../../services/contracts/secretBallot';
import { secretVoteLinkOf, secretVoteOffered } from '../../services/secretVote';
import { canParticipate } from '../../services/trustModel';
import { isDemoDataMode } from '../../services/dataMode';
import { useIssueMovers } from '../../hooks/useIssueMovers';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { displayNameFor } from '../../utils/displayName';
import { fetchDiscussionSummary, fetchVoteSummary, type VoteSummary } from './flows/shared/stageMetrics';
import { useContractSync } from './flows/shared/useContractSync';
import type { IMethod } from '../../services/interfaces';
import type { PipelineStage } from '../../types/initiative';
import styles from './StageAdvanceBar.module.scss';

// Canonical pipeline order — drives nextStage. (Mirrors InitiativeStagePanel /
// InitiativeDashboard.) The contract's set_stage takes one step at a time.
const PIPELINE_ORDER: PipelineStage[] = ['problem', 'discussion', 'proposals', 'vote', 'mandate'];

const nextOf = (stage: PipelineStage): PipelineStage | null => {
  const i = PIPELINE_ORDER.indexOf(stage);
  return i >= 0 && i < PIPELINE_ORDER.length - 1 ? PIPELINE_ORDER[i + 1] : null;
};

/** How many solutions the issue has; null when it could not be read. Solutions cannot be deleted. */
async function countSolutions(serverUrl: string, publicKey: string, issueId: string): Promise<number | null> {
  try {
    const part = await resolveInitiativeStageContract(serverUrl, publicKey, issueId, 'proposalsContractId');
    if (!part?.contractId) return null;
    const raw = await contractRead({
      serverUrl,
      publicKey,
      contractId: part.contractId,
      method: { name: 'get_proposals', values: {} } as IMethod,
    });
    if (!raw || typeof raw !== 'object') return 0;
    return Object.values(raw as Record<string, { text?: unknown }>).filter((p) => !!p && typeof p.text === 'string' && p.text).length;
  } catch {
    return null;
  }
}

/**
 * The sentence for someone who cannot move the issue on: what comes next, who
 * starts it, and whether they can now. Null at Vote (an open vote says it in
 * its ballot, a secret one with `moving.publishAfterCount`) and at Mandate.
 */
function nextLineText(t: TFunction, stage: PipelineStage, mover: string, ready: boolean): string | null {
  const next = nextOf(stage);
  if (!next || stage === 'vote') return null;
  const vars = { stage: t(`stage.${next}`), mover };
  return ready
    ? t('pathway.moving.nextReady', 'Next: {stage}. Only {mover} can start it, and can do so now.', vars)
    : t('pathway.moving.nextWaiting', 'Next: {stage}. Only {mover} can start it.', vars);
}

const NextLine: React.FC<{ children: React.ReactNode; standalone?: boolean }> = ({ children, standalone }) => (
  <p className={standalone ? `${styles.nextLine} ${styles.standalone}` : styles.nextLine}>
    <ArrowRight size={16} aria-hidden />
    <span>{children}</span>
  </p>
);

/**
 * The next-step line on its own, for a page that shows it somewhere else than
 * the bar: the Problem step puts it under the seconding count
 * (ProblemVoteFlow), and its bar then gets `showNextLine={false}`. Nothing
 * for the issue's authors, who read "Only you can …" in the bar.
 */
export const NextStepLine: React.FC<{ issueId: string; stage: PipelineStage; ready: boolean }> = ({ issueId, stage, ready }) => {
  const { t } = useI18n();
  const movers = useIssueMovers(issueId);
  if (!movers.loaded || movers.isMover) return null;
  const text = nextLineText(t, stage, movers.names, ready);
  return text ? <NextLine standalone>{text}</NextLine> : null;
};

/** A warning in a move's confirmation. */
const Warning: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className={styles.warning}>
    <AlertTriangle size={14} aria-hidden />
    <span>{children}</span>
  </p>
);

/**
 * Before a vote starts: how many members cannot vote yet because they are not
 * verified. A count, never names, and only once every member's answer is in,
 * and only when the community's rule for the Vote is "verified members".
 */
const UnverifiedWarning: React.FC<{ communityId: string }> = ({ communityId }) => {
  const { tn } = useI18n();
  const members = useAppSelector((s) => s.communities.communityMembers[communityId]);
  const { ruleFor, trustOf, trustKnown, isReady } = useCommunityTrust(communityId);
  if (!isReady || ruleFor('vote') !== 'verified' || !Array.isArray(members) || members.length === 0) return null;
  if (!members.every(trustKnown)) return null;
  const u = members.filter((m) => !canParticipate('verified', trustOf(m), true)).length;
  if (u === 0) return null;
  return (
    <Warning>
      {tn(
        'pathway.moving.warnUnverified',
        u,
        {
          one: '1 of the {m} members is not verified yet. Only verified members can vote.',
          other: '{u} of the {m} members are not verified yet. Only verified members can vote.',
        },
        { u, m: members.length },
      )}
    </Warning>
  );
};

/** What the confirmation read when it opened. `undefined`: not asked for this move; null: could not be read. */
interface MoveFacts {
  loading: boolean;
  causes?: number | null;
  solutions?: number | null;
  secret?: boolean | null;
  vote?: VoteSummary | null;
}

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
  /**
   * Whether the bar shows the next-step line to people who cannot move the
   * issue on. Default true. False where the page shows it itself (the Problem
   * step, under the seconding count, with {@link NextStepLine}).
   */
  showNextLine?: boolean;
}

/**
 * Who moves the issue on, for everyone: one line for a member ("Next: Causes.
 * Only Amina Wanjiru can start it."), and for the issue's authors their line,
 * the move button and its confirmation, which says what the move does, warns
 * when it is early, and refuses a vote with no solution. Plus the merged-into
 * banner. Writes `set_stage` through the `api.ts` seam; the contract lets
 * only authors and co-authors move an issue, one step at a time. Per-stage
 * readiness for the Problem step is injected (`ready`/`notReadyReason`).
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
  showNextLine = true,
}) => {
  const { t, tn, locale } = useI18n();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const serverUrl = useAppSelector((s) => s.user.serverUrl);
  const publicKey = useAppSelector((s) => s.user.publicKey);
  const profiles = useAppSelector((s) => s.communities.profiles);
  const movers = useIssueMovers(initiativeId);
  const titleId = useId();
  const detailsId = useId();

  const [roles, setRoles] = useState<InitiativeRoles | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const [confirm, setConfirm] = useState<MoveFacts | null>(null);
  const [advanceError, setAdvanceError] = useState<string | null>(null);
  // Read with the page, for the line and the button: undefined until answered, null when the read failed.
  const [solutionCount, setSolutionCount] = useState<number | null | undefined>(undefined);
  const [secretVote, setSecretVote] = useState<boolean | null | undefined>(undefined);
  // Bumped by the issue's events while an answer above can still change.
  const [writesSeen, setWritesSeen] = useState(0);
  const request = useRef(0);
  const titleRef = useRef<HTMLParagraphElement>(null);
  const moveRef = useRef<HTMLButtonElement>(null);
  const focusMove = useRef(false);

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

  // Solutions: a vote needs at least one, so the count decides whether it can start.
  useEffect(() => {
    if (stage !== 'proposals' || !serverUrl || !publicKey || !initiativeId) return;
    let cancelled = false;
    void countSolutions(serverUrl, publicKey, initiativeId).then((n) => {
      if (!cancelled) setSolutionCount((was) => (n === null && typeof was === 'number' ? was : n));
    });
    return () => {
      cancelled = true;
    };
  }, [stage, serverUrl, publicKey, initiativeId, writesSeen]);

  // Vote: open or secret, from the issue's own link property. It decides the
  // button's words and the line members read.
  useEffect(() => {
    if (stage !== 'vote' || !serverUrl || !publicKey || !initiativeId) return;
    let cancelled = false;
    secretVoteLinkOf(serverUrl, publicKey, initiativeId).then(
      (link) => { if (!cancelled) setSecretVote(link !== 'open'); },
      () => { if (!cancelled) setSecretVote((was) => (was === undefined ? null : was)); },
    );
    return () => {
      cancelled = true;
    };
  }, [stage, serverUrl, publicKey, initiativeId, writesSeen]);

  // Another person's first solution, or the authors making the vote secret.
  // Once there is a solution (none can be deleted) or the vote is secret
  // (the link is never replaced), nothing here changes any more.
  useContractSync(initiativeId, () => {
    if ((stage === 'proposals' && !solutionCount) || (stage === 'vote' && secretVote !== true)) {
      setWritesSeen((n) => n + 1);
    }
  });

  // The confirmation takes focus when it opens; Cancel gives it back to the move button.
  const confirmOpen = confirm !== null;
  useEffect(() => {
    if (confirmOpen) titleRef.current?.focus();
    else if (focusMove.current) {
      focusMove.current = false;
      moveRef.current?.focus();
    }
  }, [confirmOpen]);

  const nextStage = nextOf(stage);
  const merged = roles?.status === 'merged_into' && roles.mergedInto;
  const canAdvance = !!nextStage && !!roles && isAuthorOrCoAuthor(roles, publicKey);

  // The other people who can move it, for an author's own line. Never an id.
  const others = roles && publicKey
    ? [...new Set([roles.author, ...roles.coAuthors])].filter((id) => !!id && id !== publicKey)
    : [];
  const otherNames = others.map((id) =>
    displayNameFor(profiles[id])
    || (id === roles?.author
      ? t('pathway.shared.starterFallback', 'the person who started it')
      : t('pathway.shared.coAuthorFallback', 'a co-author')));
  const othersText = otherNames.length > 2
    ? tn('pathway.shared.andOthers', otherNames.length - 2, { one: '{names} and 1 other', other: '{names} and {n} others' }, {
      names: otherNames.slice(0, 2).join(', '),
    })
    : new Intl.ListFormat(locale, { type: 'conjunction' }).format(otherNames);

  const secretNow = confirm?.secret ?? secretVote ?? false;
  const moveLabel = (() => {
    switch (nextStage) {
      case 'discussion': return t('pathway.moving.toCauses', 'Move to Causes');
      case 'proposals': return t('pathway.moving.toSolutions', 'Move to Solutions');
      case 'vote': return t('pathway.moving.startVote', 'Start the vote');
      case 'mandate': return secretNow
        ? t('pathway.moving.publish', 'Publish the result')
        : t('pathway.moving.endVote', 'End the vote and publish');
      default: return '';
    }
  })();

  // Why the author's button waits, if it does. A vote cannot start with nothing to vote on.
  // The demo layer sends no events, so there a count of 0 can be old: the button
  // stays on and the confirmation, which reads again, refuses.
  const noSolutions = stage === 'proposals' && solutionCount === 0;
  const blocked = !ready
    || (stage === 'proposals' && (solutionCount === undefined || (noSolutions && !isDemoDataMode())))
    || (stage === 'vote' && secretVote === undefined);
  const reason = noSolutions
    ? t('pathway.moving.refuseNoSolutions', 'There are no solutions yet. A vote needs at least one, and none can be added once it starts.')
    : !ready ? notReadyReason : undefined;

  // The line for everyone who cannot move the issue on.
  let memberLine: string | null = null;
  if (showNextLine && movers.loaded && !movers.isMover && nextStage) {
    if (stage === 'vote') {
      memberLine = secretVote
        ? t('pathway.moving.publishAfterCount', 'After the votes are counted, only {mover} can publish the result.', { mover: movers.names })
        : null;
    } else if (stage === 'proposals') {
      memberLine = solutionCount === undefined ? null : nextLineText(t, stage, movers.names, !!solutionCount);
    } else {
      memberLine = nextLineText(t, stage, movers.names, ready);
    }
  }

  const openConfirm = () => {
    if (!nextStage || !serverUrl || !publicKey || advancing || blocked) return;
    const asked = ++request.current;
    setAdvanceError(null);
    setConfirm({ loading: nextStage !== 'discussion' });
    const done = (facts: Omit<MoveFacts, 'loading'>) => {
      if (request.current === asked) setConfirm({ loading: false, ...facts });
    };
    // Each move's confirmation reads again what it warns about.
    if (nextStage === 'proposals') {
      void fetchDiscussionSummary(serverUrl, publicKey, initiativeId).then((d) => done({ causes: d ? d.comments : null }));
    } else if (nextStage === 'vote') {
      void countSolutions(serverUrl, publicKey, initiativeId).then((n) => {
        if (n !== null) setSolutionCount(n);
        done({ solutions: n ?? solutionCount ?? null });
      });
    } else if (nextStage === 'mandate') {
      void Promise.all([
        secretVoteLinkOf(serverUrl, publicKey, initiativeId).then((link) => link !== 'open', () => null),
        fetchVoteSummary(serverUrl, publicKey, initiativeId),
      ]).then(([secret, vote]) => {
        if (secret !== null) setSecretVote(secret);
        done({ secret: secret ?? secretVote ?? null, vote });
      });
    }
  };

  const cancelConfirm = () => {
    request.current++;
    focusMove.current = true;
    setConfirm(null);
  };

  const handleAdvance = async () => {
    if (!nextStage || !serverUrl || !publicKey || advancing || !confirm || confirm.loading) return;
    if (nextStage === 'vote' && confirm.solutions === 0) return;
    request.current++;
    focusMove.current = true;
    setAdvancing(true);
    setConfirm(null);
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

  // The confirmation's content: warnings that apply, what the move does, then that it is for good.
  const warnings: string[] = [];
  const effects: string[] = [];
  let refused = false;
  if (confirm && !confirm.loading) {
    if (nextStage === 'discussion') {
      effects.push(t('pathway.moving.effectCauses', 'Seconding closes, and the problem text can no longer be edited. Members name what causes the problem.'));
    } else if (nextStage === 'proposals') {
      if (confirm.causes === 0) warnings.push(t('pathway.moving.warnNoCauses', 'No causes yet. Solutions will not answer a cause.'));
      effects.push(t('pathway.moving.effectSolutions', 'Members can add solutions and back them. Causes stay open.'));
    } else if (nextStage === 'vote') {
      if (confirm.solutions === 0) {
        refused = true;
        warnings.push(t('pathway.moving.refuseNoSolutions', 'There are no solutions yet. A vote needs at least one, and none can be added once it starts.'));
      } else {
        if (confirm.solutions === 1) warnings.push(t('pathway.moving.warnOneSolution', 'There is only one solution. Voters will have nothing to choose between.'));
        effects.push(t('pathway.moving.effectVote', 'Voting starts at once. Nobody can add or back solutions after this. Anyone who can read this issue will see who gave hearts to what.'));
        if (secretVoteOffered()) {
          effects.push(t('pathway.moving.effectVoteSecretOffer', 'To make it secret, set that up right after it starts, before anyone votes.'));
        }
      }
    } else if (nextStage === 'mandate') {
      const vote = confirm.vote;
      const tied = !!vote && vote.tied.length > 1;
      if (confirm.secret) {
        if (tied) warnings.push(t('dashboard.advance.effect.tied', 'The vote is tied. If you end it now, no solution wins.'));
        effects.push(t('pathway.moving.effectEndSecret', 'This is a secret vote. You can publish the result only after voting closes and the votes are counted.'));
      } else {
        if (vote && vote.voters > 0) {
          warnings.push(tn('pathway.moving.warnVoted', vote.voters, {
            one: '1 member has voted so far. Ending now leaves out everyone who has not voted.',
            other: '{n} members have voted so far. Ending now leaves out everyone who has not voted.',
          }));
        }
        if (tied) warnings.push(t('dashboard.advance.effect.tied', 'The vote is tied. If you end it now, no solution wins.'));
        else if (vote && vote.voters === 0) {
          warnings.push(t('dashboard.advance.effect.empty', 'No votes have been counted yet. If you end it now, no solution wins.'));
        }
        effects.push(t('pathway.moving.effectEndOpen', 'Voting ends now. The solution with the most hearts becomes the mandate. Nobody can vote after this.'));
      }
    }
  }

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

      {memberLine && <NextLine>{memberLine}</NextLine>}

      {canAdvance && (
        <div className={styles.advanceBar}>
          <p className={styles.moverLine}>
            {otherNames.length > 0
              ? t('pathway.moving.youAndOthersMove', 'Only you and {names} can move this issue to the next step.', { names: othersText })
              : t('pathway.moving.youMove', 'Only you can move this issue to the next step.')}
          </p>
          {reason && !confirm && <p className={styles.reason}>{reason}</p>}
          {advanceError && (
            <div className={styles.advanceWarning} role="alert">
              <AlertTriangle size={14} aria-hidden />
              <span>{advanceError}</span>
            </div>
          )}
          {confirm ? (
            <div className={styles.confirm} role="group" aria-labelledby={titleId}>
              <p id={titleId} ref={titleRef} tabIndex={-1} className={styles.confirmTitle}>
                {t('pathway.moving.confirmTitle', '{action}?', { action: moveLabel })}
              </p>
              <div id={detailsId} className={styles.confirmDetails}>
                {confirm.loading ? (
                  <p className={styles.effect}>{t('common.loading', 'Loading…')}</p>
                ) : (
                  <>
                    {warnings.map((w) => <Warning key={w}>{w}</Warning>)}
                    {nextStage === 'vote' && !refused && <UnverifiedWarning communityId={communityId} />}
                    {effects.map((e) => <p key={e} className={styles.effect}>{e}</p>)}
                    {!refused && <p className={styles.noReturn}>{t('pathway.moving.noReturn', 'It cannot go back a step.')}</p>}
                  </>
                )}
              </div>
              <div className={styles.confirmActions}>
                <button
                  type="button"
                  className={styles.confirmYes}
                  onClick={handleAdvance}
                  disabled={advancing || confirm.loading || refused}
                  aria-describedby={detailsId}
                >
                  {moveLabel}
                </button>
                <button type="button" className={styles.confirmNo} onClick={cancelConfirm}>
                  {t('common.cancel', 'Cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              ref={moveRef}
              className={styles.advanceButton}
              onClick={openConfirm}
              disabled={advancing || blocked}
            >
              {advancing ? t('dashboard.advance.moving', 'Moving...') : moveLabel}
            </button>
          )}
        </div>
      )}
    </>
  );
};

export default StageAdvanceBar;
