import React, { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Lightbulb, Vote, ScrollText, ArrowRight } from 'lucide-react';
import { useAppSelector } from '../store/hooks';
import { useAllInitiatives } from '../hooks/useAllInitiatives';
import AppHeader from '../components/AppHeader';
import { ErrorState } from '../components/shared';
import EmptyHome from '../components/home/EmptyHome';
import MessagesLine from '../components/home/MessagesLine';
import ForYou, { type ForYouIssue } from '../components/home/ForYou';
import CountPending from '../components/initiative/CountPending';
import IssueCard from '../components/initiative/IssueCard';
import { stepOf } from '../components/initiative/IssueCard.facts';
import { byClose } from '../services/issueReads';
import { voteNow } from '../services/pathway/voteClock';
import { useFeedReturn } from '../components/initiative/IssueCard.scroll';
import type { Step } from '../types/pathway';
import { useT } from '../i18n';
import styles from './HomeView.module.scss';
import cs from './Container.module.scss';

// A normalised card the Home renders for a real initiative. communityId is
// always set (every card comes from useAllInitiatives, real communities
// only) — author/authorName/hostServer/hostAgent/createdAt stay optional
// since a given initiative's own data may legitimately be missing them.
interface HomeCard {
  id: string;
  title: string;
  description: string;
  /** The step the issue shows (a Causes issue lists under Problems; a short issue has no Causes step). */
  stage: Step;
  short: boolean | null;
  communityName: string;
  communityId: string;
  authorName?: string;
  hostServer?: string;
  hostAgent?: string;
  createdAt?: number;
  /** When its open vote closes, if a time is set. */
  closesAt: string | null;
  /** The reader's own short issue, which may wait for them to move it on. */
  waitsForYou: boolean;
}

type ActiveStage = 'problem' | 'proposals' | 'vote';
/** Open votes whose line home reads for "For you", though it shows three as cards: each has a closing date. */
const OPEN_VOTES_READ = 6;

const SECTIONS: {
  stage: ActiveStage;
  icon: React.ComponentType<{ size?: number }>;
  titleKey: string;
  titleFallback: string;
  limit: number;
}[] = [
  // Open votes first: they are the ones with a closing time.
  { stage: 'vote', icon: Vote, titleKey: 'home.votes', titleFallback: 'Open votes', limit: 3 },
  { stage: 'problem', icon: AlertCircle, titleKey: 'home.problems', titleFallback: 'Problems', limit: 3 },
  { stage: 'proposals', icon: Lightbulb, titleKey: 'home.proposals', titleFallback: 'Solutions', limit: 2 },
];

/**
 * The front door — a cross-community overview that mixes a few open Votes,
 * Problems and Solutions (in that order) drawn from across all of the user's communities (each
 * card labelled with its community), plus a slim "Recent decisions" strip for
 * mandates. Discussion-stage initiatives list under Problems (W3, §5 rule 10 —
 * mirrors the stage feed: a problem being discussed is still a problem).
 * Shows a genuine empty state when the user has no real initiatives anywhere
 * — never mockup content. The per-stage browse lives in the global
 * StageFooter / StageFeedView; this page never renders the heavy inline flows.
 */
const HomeView: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const { starred } = useAppSelector((s) => s.preferences);
  const { initiatives, isLoading, hasError, notLoaded, isRetrying, isComplete, retry } = useAllInitiatives();
  // Back from an issue: the page where its card was.
  useFeedReturn(!isLoading);

  const isStarred = useCallback(
    (communityId?: string) => !!communityId && starred.includes(communityId),
    [starred],
  );

  const [openedAt] = useState(voteNow);

  // Group real initiatives by their resolved stage (unresolved ones excluded),
  // then float initiatives from starred communities to the top of each section, and above them the
  // reader's own short issues that may wait for them: home reads the lines of the first few only, so
  // an older one would otherwise wait unseen. Open votes come in the order they close.
  // `initiatives` is already newest-first and Array.sort is stable, so within
  // both the starred and non-starred groups the newest-first order is preserved.
  // (Hidden communities never reach us — useAllInitiatives filters them out.)
  const realByStage = useMemo(() => {
    const map: Record<string, HomeCard[]> = {};
    for (const i of initiatives) {
      const step = stepOf(i.stage);
      if (!step) continue;
      // Discussion is a function, not a stage (W3): those items are problems
      // in the Problem→Solutions gap, so they list under Problems here.
      const bucket = step === 'discussion' ? 'problem' : step;
      (map[bucket] ||= []).push({
        id: i.id,
        title: i.title || t('community.untitled', 'Untitled issue'),
        description: i.description || '',
        stage: step,
        short: i.short,
        communityName: i.communityName,
        communityId: i.communityId,
        authorName: i.authorName,
        hostServer: i.hostServer,
        hostAgent: i.hostAgent,
        createdAt: i.createdAt,
        closesAt: i.closesAt,
        waitsForYou: i.waitsForYou,
      });
    }
    for (const stage of Object.keys(map)) {
      map[stage].sort(
        (a, b) => Number(b.waitsForYou) - Number(a.waitsForYou)
          || (stage === 'vote' ? byClose(a.closesAt, b.closesAt, openedAt) : 0)
          || Number(isStarred(b.communityId)) - Number(isStarred(a.communityId)),
      );
    }
    return map;
  }, [initiatives, isStarred, openedAt, t]);

  // Empty-section handling: sections with nothing real in them just don't
  // render (the per-section `cards.length === 0` guard below) — no mockup
  // backfill. When there's NO real initiative anywhere, the whole page shows
  // one genuine empty state instead.
  const hasReal = Object.keys(realByStage).length > 0;
  // Nothing to show yet, but an answer is on its way: never "Nothing here yet" meanwhile.
  const isWaiting = isLoading || (!hasReal && (isRetrying || initiatives.some((i) => i.stage === undefined)));
  const isEmpty = !isWaiting && !hasReal;

  const source = realByStage;
  const mandates = (source.mandate || []).slice(0, 4);

  // "For you" reads the lines of the issues home shows as cards, and of the six open votes that close first (they have dates).
  const forYouIssues: ForYouIssue[] = useMemo(
    () => Object.values(realByStage).flat()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map((c) => ({
        id: c.id,
        title: c.title,
        stage: c.stage,
        short: c.short === true,
        communityId: c.communityId,
        communityName: c.communityName,
        hostServer: c.hostServer,
        hostAgent: c.hostAgent,
        createdAt: c.createdAt,
      })),
    [realByStage],
  );
  const probe = useMemo(
    () => SECTIONS.flatMap((section) =>
      (realByStage[section.stage] || []).slice(0, section.stage === 'vote' ? OPEN_VOTES_READ : section.limit).map((c) => c.id)),
    [realByStage],
  );

  // The feeds' card: one link to the issue's page, at the node and agent that keep it. Without them
  // (`_/_`) the page finds them in the community's list. Titles are h3, under the sections' h2.
  const renderCard = (card: HomeCard) => (
    <li key={card.id}>
      <IssueCard
        issueId={card.id}
        communityId={card.communityId}
        host={card.hostServer && card.hostAgent ? card.hostServer : '_'}
        agent={card.hostServer && card.hostAgent ? card.hostAgent : '_'}
        title={card.title}
        text={card.description}
        stage={card.stage}
        short={card.short}
        communityName={card.communityName}
        meta={card.authorName ?? ''}
        createdAt={card.createdAt}
        starred={isStarred(card.communityId)}
      />
    </li>
  );

  return (
    <div className={`${cs.container} ${styles.wide}`}>
      <AppHeader
        title={t('home.title', 'Across your communities')}
        subtitle={t('home.subtitle', 'What people in your communities are working on now, from problems to results.')}
      />

      <main id="main" tabIndex={-1} className={styles.home}>
        {hasError && !isWaiting && !isRetrying && (
          <ErrorState
            compact
            className={styles.fullRow}
            title={notLoaded === 'issues'
              ? t('council.h.home.issuesNotLoaded', 'Some issues did not load.')
              : t('feed.loadFailed', 'Some communities did not load.')}
            onRetry={retry}
          />
        )}
        {(isWaiting || isRetrying) && (
          <div className={styles.feedLoading}>
            <div className="loading-spinner-small" />
            <p>{t('home.loading', 'Loading what your communities are working on…')}</p>
          </div>
        )}
        {isWaiting || (isEmpty && hasError) ? null : isEmpty ? (
          // Someone with no issue yet can still have been written to.
          <>
            <MessagesLine className={styles.fullRow} />
            <EmptyHome className={styles.fullRow} />
          </>
        ) : (
          <>
            <ForYou issues={forYouIssues} probe={probe} complete={isComplete} />
            {SECTIONS.map((section) => {
              const cards = (source[section.stage] || []).slice(0, section.limit);
              if (cards.length === 0) return null;
              const Icon = section.icon;
              return (
                <section key={section.stage} className={styles.section}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.sectionTitle}>
                      <Icon size={18} aria-hidden />
                      {t(section.titleKey, section.titleFallback)}
                    </h2>
                    <button className={styles.seeAll} onClick={() => navigate(`/stage/${section.stage}`)}>
                      {t('home.seeAll', 'See all')}
                      <ArrowRight size={16} aria-hidden />
                    </button>
                  </div>
                  <ul className={styles.cards} role="list">{cards.map(renderCard)}</ul>
                </section>
              );
            })}

            {mandates.length > 0 && (
              <section className={`${styles.section} ${styles.mandates}`}>
                <div className={styles.sectionHeader}>
                  <h2 className={styles.sectionTitle}>
                    <ScrollText size={18} aria-hidden />
                    {t('home.mandates', 'Recent results')}
                  </h2>
                  <button className={styles.seeAll} onClick={() => navigate('/stage/mandate')}>
                    {t('home.seeAll', 'See all')}
                    <ArrowRight size={16} aria-hidden />
                  </button>
                </div>
                <div className={styles.mandateStrip}>
                  {mandates.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={styles.mandateCard}
                      onClick={() => navigate(`/mandate/${m.communityId}/${m.id}`)}
                    >
                      <span className={styles.mandateCommunity}>{m.communityName}</span>
                      <span className={styles.mandateTitle}>{m.title}</span>
                      <CountPending issueId={m.id} className={styles.mandateCommunity} />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default HomeView;
