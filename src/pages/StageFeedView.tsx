import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, MessageCircle, Lightbulb, Vote, ScrollText } from 'lucide-react';
import { useAppSelector } from '../store/hooks';
import { useAllInitiatives } from '../hooks/useAllInitiatives';
import type { PipelineStage } from '../types/initiative';
import AppHeader from '../components/AppHeader';
import { Banner, EmptyState, ErrorState, SegmentedControl } from '../components/shared';
import { rememberIssuesStage } from '../components/shared/issuesStage';
import IssueCard from '../components/initiative/IssueCard';
import { stepOf } from '../components/initiative/IssueCard.facts';
import { useOldIssueLinks, type IssueLinkTarget } from '../components/initiative/IssueCard.links';
import { useFeedReturn } from '../components/initiative/IssueCard.scroll';
import { useT } from '../i18n';
import { focusMain } from '../utils/focusMain';
import { getHintSeen, markHintSeen } from '../components/onboarding/welcomeHints';
import styles from './StageFeedView.module.scss';
import cs from './Container.module.scss';

// Vocabulary: an *initiative* is the effort that travels the pipeline; a
// *problem* is its Stage-1 founding statement (see CreateInitiativePage for the
// full decision). Copy below keeps "initiative" as the object and "problem" for
// Stage 1 only.
// Labels are t()-wired at the use sites via the shared `nav.*` keys (the value
// here is the English fallback). Per-stage banner copy lives in the render.
const STAGE_CONFIG: Record<string, { label: string; icon: React.ComponentType<{ size?: number }> }> = {
  problem: { label: 'Problem', icon: AlertCircle },
  discussion: { label: 'Causes', icon: MessageCircle },
  proposals: { label: 'Solutions', icon: Lightbulb },
  vote: { label: 'Vote', icon: Vote },
  mandate: { label: 'Results', icon: ScrollText },
};

// The per-stage intro, rendered as the header subtitle (S23 — formerly a blue
// info card floating below an eyebrowed title).
const STAGE_SUBTITLES: Record<string, { key: string; fallback: string }> = {
  problem: { key: 'council.p.feed.problemInfo', fallback: 'Members say which problems matter to them and what causes them.' },
  proposals: { key: 'pathway.feed.proposalsInfo', fallback: 'Add solutions and back the ones you support. The person who started the issue starts the vote.' },
  vote: { key: 'stagefeed.vote.info', fallback: 'Give hearts to the solutions you support.' },
  mandate: { key: 'stagefeed.mandate.info', fallback: 'Results of votes in communities.' },
};

/** The four stages the Issues page shows, in the pathway's order (Causes list under Problem). */
const BROWSE_STAGES = ['problem', 'proposals', 'vote', 'mandate'] as const;
type BrowseStage = (typeof BROWSE_STAGES)[number];
const isBrowseStage = (id: string): id is BrowseStage => (BROWSE_STAGES as readonly string[]).includes(id);

const StageFeedView: React.FC = () => {
  const { stageId } = useParams<{ stageId: string }>();
  const t = useT();
  const navigate = useNavigate();
  const [showStageIntro, setShowStageIntro] = useState(() => !getHintSeen('stageFeedIntro'));
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);

  const stage = (stageId || 'problem') as PipelineStage;
  const config = STAGE_CONFIG[stage] || STAGE_CONFIG.problem;

  // Cross-community aggregation + per-initiative stage resolution lives in one
  // shared hook (also powers the cross-community Home).
  const { initiatives, isLoading, hasError, notLoaded, isRetrying, retry } = useAllInitiatives();

  // Filter initiatives to the current stage (excludes unresolved / _unknown).
  // Discussion-stage initiatives surface in the Problem feed (Eston,
  // 2026-07-04) — discussion has no feed of its own, and without this they'd
  // vanish from stage browsing for the whole phase. Their card's step line says
  // "Causes · step 2 of 5". A short issue has no Causes step: the hook already
  // gives its `discussion` as Solutions, so it lists there.
  const stageInitiatives = useMemo(
    () =>
      initiatives.filter(
        (item) => item.stage === stage || (stage === 'problem' && item.stage === 'discussion'),
      ),
    [initiatives, stage],
  );

  // Old links that opened a card in place (`?open=X`) go on to the issue's page.
  const linkTarget = useCallback(
    (issueId: string): IssueLinkTarget | null => {
      const item = initiatives.find((i) => i.id === issueId);
      return item
        ? {
            issueId: item.id,
            communityId: item.communityId,
            host: item.hostServer || serverUrl || 'local',
            agent: item.hostAgent || publicKey || 'local',
            title: item.title,
            text: item.description ?? '',
            createdAt: item.createdAt,
          }
        : null;
    },
    [initiatives, serverUrl, publicKey],
  );
  useOldIssueLinks(linkTarget, !isLoading);
  // A spinner only on the first load: once cards show, a later read (a new
  // issue whose stage is not read yet) leaves them in place.
  const showLoading = isRetrying || (isLoading && stageInitiatives.length === 0);
  // Back from an issue lands on its card, where it was on the screen.
  useFeedReturn(!showLoading);

  // No sample fallback here — once loading is done, a stage with no real
  // initiatives just shows the empty state below, never mockup content.
  const isEmpty = stageInitiatives.length === 0 && !isLoading && !isRetrying;

  const StageIcon = config.icon;

  // The main bar's Issues tab comes back to the stage shown last.
  useEffect(() => {
    if (isBrowseStage(stage)) rememberIssuesStage(stage);
  }, [stage]);

  // Discussion is no longer a browse stage (Unit 5) — it lives only as a
  // per-post thread reached via "Discuss this". Any old /stage/discussion link
  // lands on the Problem feed, and so does an address that names no stage. Placed after all hooks to keep their order stable.
  if (!isBrowseStage(stage)) {
    return <Navigate to="/stage/problem" replace />;
  }

  return (
    <div className={cs.container}>
      <AppHeader
        title={t('nav.tab.issues', 'Issues')}
        subtitle={STAGE_SUBTITLES[stage] ? t(STAGE_SUBTITLES[stage].key, STAGE_SUBTITLES[stage].fallback) : undefined}
      />

      <main id="main" tabIndex={-1} className={styles.feedContainer}>
        {/* The four stages of every issue, across the reader's communities (they were the
            main bar's four tabs until 26 Dec 2026). Each is its own address, /stage/<id>. */}
        <SegmentedControl<BrowseStage>
          ariaLabel={t('nav.browseByStage', 'Browse by stage')}
          options={BROWSE_STAGES.map((id) => ({ value: id, label: t(`nav.${id}`, STAGE_CONFIG[id].label) }))}
          value={stage as BrowseStage}
          onChange={(next) => navigate(`/stage/${next}`, { replace: true })}
          fullWidth
          wrap
        />

        {showStageIntro && (
          <Banner
            tone="info"
            title={t('howGloki.pointer.title', 'How Gloki works')}
            onDismiss={() => { markHintSeen('stageFeedIntro'); setShowStageIntro(false); requestAnimationFrame(focusMain); }}
            dismissLabel={t('common.dismiss', 'Dismiss')}
          >
            {t(
              'howGloki.pointer.body',
              'Every issue moves from a problem and its causes to solutions, a vote and a result. This page shows the ones at {stage}.',
              { stage: t(`nav.${stage}`, config.label) },
            )}
          </Banner>
        )}

        {showLoading && (
          <div className={styles.feedLoading}>
            <div className="loading-spinner-small" />
            <p>{t('stagefeed.loading.body', 'Loading from your communities…')}</p>
          </div>
        )}

        {hasError && !isLoading && !isRetrying && (
          <ErrorState
            compact
            title={notLoaded === 'issues'
              ? t('council.h.home.issuesNotLoaded', 'Some issues did not load.')
              : t('feed.loadFailed', 'Some communities did not load.')}
            onRetry={retry}
          />
        )}

        {isEmpty && !hasError && (
          <EmptyState
            icon={<StageIcon size={32} />}
            title={t('stagefeed.empty.title', 'No issues at this stage')}
            message={t('stagefeed.empty.body', 'Issues from your communities show here when they reach this stage.')}
          />
        )}

        {/* No h2 sits between the page's h1 and the cards here, so their titles are h2. */}
        {stageInitiatives.map((item) => {
          const step = stepOf(item.stage);
          return step ? (
            <IssueCard
              key={item.id}
              issueId={item.id}
              communityId={item.communityId}
              host={item.hostServer || serverUrl || 'local'}
              agent={item.hostAgent || publicKey || 'local'}
              title={item.title}
              text={item.description ?? ''}
              stage={step}
              short={item.short}
              communityName={item.communityName}
              meta={item.authorName ?? ''}
              createdAt={item.createdAt}
              headingLevel={2}
            />
          ) : null;
        })}
      </main>
    </div>
  );
};

export default StageFeedView;
