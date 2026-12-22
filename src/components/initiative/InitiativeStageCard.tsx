import React, { useId, useState } from 'react';
import { ChevronDown, ChevronUp, ArrowRight, Flag, ExternalLink } from 'lucide-react';
import { Button, Card, Badge, UserIdentity } from '../shared';
import type { UserIdentityProps } from '../shared';
import { STAGE_META } from '../community/stageMeta';
import { formatTimeAgo } from '../../utils/formatTimeAgo';
import { useT } from '../../i18n';
import type { PipelineStage } from '../../types/initiative';
import { statusAccessibleName, type DiscussionStatus } from '../../utils/discussionStatus';
import InitiativeStageStrip from './InitiativeStageStrip';
import DiscussionPill from './DiscussionPill';
import { DiscussionStatusPill } from './DiscussionStatusPill';
import styles from './InitiativeStageCard.module.scss';

/** The read-zone data for one initiative card, independent of stage. */
export type StagePost = {
  stage: PipelineStage;
  /** The text under the title: up to three lines of the problem statement. */
  headline: string;
  /** The issue's short title, shown above the text on every feed card (since the
   *  21 Dec 2026 build; DESIGN_SYSTEM.md, Cards). Hidden when it equals the
   *  headline (the fallback case). */
  title?: string;
  /** e.g. "Started by Mei Chen". */
  byline?: string;
  /** Author public key — drives the trust badge (when present). */
  authorKey?: string;
  /** ISO 3166-1 alpha-2 country code for the author — renders a flag before the byline name. */
  authorCountry?: string;
  createdAt?: number;
  sdg?: { id: number | string; label: string };
  scope?: 'global' | 'community';
  countryCount?: number;
  source?: { label: string; url: string };
};

interface InitiativeStageCardProps {
  post: StagePost;
  trustState?: UserIdentityProps['trustState'];
  vouchCount?: number;
  expanded: boolean;
  onToggle: () => void;
  /** The blue "Open the full {stage}" action. Omit (with openLabel) for card-only
   *  stages that have no dedicated page — the button is then not rendered. */
  onOpen?: () => void;
  /** Already-translated label for the open button. */
  openLabel?: string;
  /** A single muted line shown when collapsed (e.g. "12 agree · weigh in"). */
  collapsedTeaser?: React.ReactNode;
  /** Style the collapsed teaser as a tappable affordance (primary + semibold)
   *  instead of muted info — for CTA teasers like "Cast your vote". */
  teaserAction?: boolean;
  /** Routing context for the per-initiative stage strip (the follow-this-initiative
   *  control rendered atop the expanded panel). Omit to hide the strip. */
  stageNav?: {
    communityId: string;
    initiativeId: string;
    hostServer: string;
    hostAgent: string;
  };
  /** Extra controls rendered in the footer chin, after the Discussion pill and
   *  before the blue open action — e.g. the Problem card's "Suggest" pill + code
   *  chip (S30 A-5, {@link ProblemChinExtras}). */
  chinExtras?: React.ReactNode;
  /** Community display name, when cheaply in scope at the call site — feeds the
   *  scoped Consensus sentence on the five-band {@link DiscussionStatusPill}
   *  (S35 fix-round F4). Omit to fall back to the unscoped sentence. */
  communityName?: string;
  /** The per-stage Engage UI — rendered only when expanded, in the shaded panel. */
  children?: React.ReactNode;
}

/**
 * The one shared card shell for every pipeline stage. Two zones, never
 * interleaved: a **Read** summary (a stage pill, the content as the headline, a
 * single byline) that's always visible, over an **Engage** panel (the per-stage
 * quick action + a blue "Open the full {stage}") revealed on expand. Collapsed it
 * shows just the read summary + an optional one-line teaser — scan fast, dive on
 * tap (the Mandate-card model generalised to all stages).
 */
const InitiativeStageCard: React.FC<InitiativeStageCardProps> = ({
  post,
  trustState,
  expanded,
  onToggle,
  onOpen,
  openLabel,
  collapsedTeaser,
  teaserAction,
  stageNav,
  chinExtras,
  children,
  communityName,
}) => {
  const t = useT();
  const meta = STAGE_META[post.stage] || STAGE_META.problem;
  const Icon = meta.icon;
  const panelId = useId();
  const showTitle = !!post.title && post.title !== post.headline;
  const [discussionStatus, setDiscussionStatus] = useState<DiscussionStatus | null>(null);
  // The toggle button is named by what it shows (stage, title, text, byline).
  // The status chip inside it is `decorative`; its meaning is added once as
  // hidden words. (An aria-label here used to replace the stage and the text.)
  const statusSpoken = discussionStatus ? statusAccessibleName(t, discussionStatus, communityName) : null;

  return (
    <Card as="article" className={styles.card}>
      <button
        type="button"
        className={styles.summary}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <span className={styles.badgeRow}>
          <Badge tone="stage">
            <span className={styles.badgeInner}>
              <Icon size={12} />
              {t(meta.labelKey, meta.labelDefault)}
            </span>
          </Badge>
          {/* Five-band Causes status (S35 D6/F3-F5): read-only, resolves its own
              discussion sub-contract — renders nothing until one exists.
              `communityName` is passed through when the call site has one in
              scope (S35 fix-round F4); otherwise the off-app scoped Consensus
              sentence falls back to an unscoped one. Rendered `decorative`:
              the hidden words after it say the status once. */}
          {stageNav && (
            <DiscussionStatusPill
              initiativeId={stageNav.initiativeId}
              communityName={communityName}
              decorative
              onStatus={setDiscussionStatus}
            />
          )}
          {statusSpoken && <span className={styles.statusSpoken}>{statusSpoken}.</span>}
          {expanded ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
        </span>

        {showTitle && <span className={styles.titleLine}>{post.title}</span>}
        <span className={`${styles.headline} ${showTitle ? styles.headlineWithTitle : ''}`}>
          {post.headline}
        </span>

        {post.byline && (
          <span className={styles.byline}>
            <UserIdentity
              name={post.byline}
              countryCode={post.authorCountry}
              trustState={trustState}
              size="sm"
            />
            {post.createdAt != null && (
              <span className={styles.date}>{formatTimeAgo(t, post.createdAt)}</span>
            )}
          </span>
        )}
      </button>

      {expanded ? (
        <div id={panelId} className={styles.panel}>
          {stageNav && (
            <div className={styles.stageNavRow}>
              <InitiativeStageStrip current={post.stage} />
            </div>
          )}
          {(post.scope || post.sdg || post.countryCount || post.source) && (
            <div className={styles.metaLine}>
              {post.scope && (
                <Badge tone={post.scope === 'global' ? 'info' : 'primary'} size="sm">
                  {post.scope === 'global'
                    ? t('problems.scopeGlobal', 'Global problem')
                    : t('problems.scopeCommunity', 'Community problem')}
                </Badge>
              )}
              {post.sdg && (
                <span className={styles.metaItem}>
                  {t('problems.sdgTag', 'SDG {id} · {label}', { id: post.sdg.id, label: post.sdg.label })}
                </span>
              )}
              {post.countryCount ? (
                <span className={styles.metaItem}>
                  <Flag size={13} aria-hidden />
                  {t('problems.nCountries', '{n} countries', { n: post.countryCount })}
                </span>
              ) : null}
              {post.source && (
                <a
                  className={styles.metaItem}
                  href={post.source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={16} aria-hidden />
                  {post.source.label}
                </a>
              )}
            </div>
          )}

          <div className={styles.engage}>
            {children}
          </div>
          {/* Card footer chin (S25): the persistent Discussion pill (S16: a
              function reachable at every stage) beside the blue open action —
              a sibling AFTER the engage body so the $gray-50 well + the
              $footer-surface chin read as a two-tone footer, and the card's
              overflow:hidden clips the chin's bottom corners. */}
          {(stageNav || chinExtras || (onOpen && openLabel)) && (
            <div className={styles.chin}>
              {stageNav && (
                <DiscussionPill
                  initiativeId={stageNav.initiativeId}
                  communityId={stageNav.communityId}
                  hostServer={stageNav.hostServer}
                  hostAgent={stageNav.hostAgent}
                  communityName={communityName}
                />
              )}
              {chinExtras}
              {onOpen && openLabel && (
                <Button
                  variant="primary"
                  size="md"
                  onClick={onOpen}
                  rightIcon={<ArrowRight size={16} aria-hidden />}
                  className={styles.openBtn}
                >
                  {openLabel}
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        collapsedTeaser ? (
          <div className={`${styles.teaser} ${teaserAction ? styles.teaserAction : ''}`}>
            {collapsedTeaser}
          </div>
        ) : null
      )}
    </Card>
  );
};

export default InitiativeStageCard;
