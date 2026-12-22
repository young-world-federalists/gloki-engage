import React, { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Lightbulb, Vote, ScrollText, ArrowRight, Star, Megaphone } from 'lucide-react';
import { useAppSelector } from '../store/hooks';
import { useAllInitiatives } from '../hooks/useAllInitiatives';
import { formatTimeAgo } from '../utils/formatTimeAgo';
import AppHeader from '../components/AppHeader';
import { UserIdentity, EmptyState, ErrorState } from '../components/shared';
import { useCommunityTrust } from '../hooks/useCommunityTrust';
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
  communityName: string;
  communityId: string;
  authorName?: string;
  /** Author public key, used to resolve trust. */
  author?: string;
  hostServer?: string;
  hostAgent?: string;
  createdAt?: number;
}

// One Home initiative card. Its own component so it can resolve the author's
// trust in that card's community.
const HomeInitiativeCard: React.FC<{
  card: HomeCard;
  starred: boolean;
  onOpen: () => void;
  onCommunityClick: (communityId: string) => void;
}> = ({ card, starred, onOpen, onCommunityClick }) => {
  const t = useT();
  const trust = useCommunityTrust(card.communityId);
  const profiles = useAppSelector((s) => s.communities.profiles);
  return (
    <div className={styles.card}>
      <div className={styles.cardTop}>
        {starred && (
          <Star size={12} className={styles.starIcon} aria-label={t('home.starred', 'Starred community')} />
        )}
        <button type="button" className={styles.communityLink} onClick={() => onCommunityClick(card.communityId)}>
          {card.communityName}
        </button>
      </div>
      <h3 className={styles.cardTitle}>
        <button type="button" className={styles.cardTitleButton} onClick={onOpen}>
          {card.title}
        </button>
      </h3>
      {card.description && <p className={styles.cardDesc}>{card.description}</p>}
      {(card.authorName || card.createdAt) && (
        <div className={styles.cardFoot}>
          {card.authorName && card.author ? (
            <UserIdentity
              name={card.authorName}
              countryCode={profiles[card.author]?.country}
              trustState={trust.trustOf(card.author)}
              size="sm"
            />
          ) : card.authorName ? (
            <span className={styles.author}>{card.authorName}</span>
          ) : null}
          {card.createdAt ? <span className={styles.time}>{formatTimeAgo(t, card.createdAt)}</span> : null}
        </div>
      )}
    </div>
  );
};

type ActiveStage = 'problem' | 'proposals' | 'vote';

const SECTIONS: {
  stage: ActiveStage;
  icon: React.ComponentType<{ size?: number }>;
  titleKey: string;
  titleFallback: string;
  limit: number;
}[] = [
  { stage: 'problem', icon: AlertCircle, titleKey: 'home.problems', titleFallback: 'Problems', limit: 3 },
  { stage: 'proposals', icon: Lightbulb, titleKey: 'home.proposals', titleFallback: 'Solutions', limit: 2 },
  { stage: 'vote', icon: Vote, titleKey: 'home.votes', titleFallback: 'Open votes', limit: 2 },
];

/**
 * The front door — a cross-community overview that mixes a few Problems,
 * Solutions and Votes drawn from across all of the user's communities (each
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
  const { initiatives, isLoading, hasError, retry } = useAllInitiatives();

  const isStarred = useCallback(
    (communityId?: string) => !!communityId && starred.includes(communityId),
    [starred],
  );

  // Group real initiatives by their resolved stage (unresolved ones excluded),
  // then float initiatives from starred communities to the top of each section.
  // `initiatives` is already newest-first and Array.sort is stable, so within
  // both the starred and non-starred groups the newest-first order is preserved.
  // (Hidden communities never reach us — useAllInitiatives filters them out.)
  const realByStage = useMemo(() => {
    const map: Record<string, HomeCard[]> = {};
    for (const i of initiatives) {
      if (!i.stage || i.stage === '_unknown') continue;
      // Discussion is a function, not a stage (W3): those items are problems
      // in the Problem→Solutions gap, so they list under Problems here.
      const bucket = i.stage === 'discussion' ? 'problem' : i.stage;
      (map[bucket] ||= []).push({
        id: i.id,
        title: i.title || t('community.untitled', 'Untitled issue'),
        description: i.description || '',
        communityName: i.communityName,
        communityId: i.communityId,
        authorName: i.authorName,
        author: i.author,
        hostServer: i.hostServer,
        hostAgent: i.hostAgent,
        createdAt: i.createdAt,
      });
    }
    for (const stage of Object.keys(map)) {
      map[stage].sort(
        (a, b) => Number(isStarred(b.communityId)) - Number(isStarred(a.communityId)),
      );
    }
    return map;
  }, [initiatives, isStarred, t]);

  // Empty-section handling: sections with nothing real in them just don't
  // render (the per-section `cards.length === 0` guard below) — no mockup
  // backfill. When there's NO real initiative anywhere, the whole page shows
  // one genuine empty state instead.
  const hasReal = Object.keys(realByStage).length > 0;
  const isEmpty = !isLoading && !hasReal;

  const source = realByStage;
  const mandates = (source.mandate || []).slice(0, 4);

  const openInitiative = (card: HomeCard) => {
    // The issue page, at the node and agent that keep the issue. Without them
    // (`_/_`) the page finds them in the community's list. The title goes along
    // so the page can show it while the issue is read.
    const host = card.hostServer && card.hostAgent
      ? `${encodeURIComponent(card.hostServer)}/${encodeURIComponent(card.hostAgent)}`
      : '_/_';
    navigate(`/initiative/${host}/${card.communityId}/${card.id}`, { state: { title: card.title } });
  };

  const handleCommunityClick = (communityId: string) => {
    navigate(`/community/${communityId}/initiative`);
  };

  const renderCard = (card: HomeCard) => (
    <HomeInitiativeCard
      key={card.id}
      card={card}
      starred={isStarred(card.communityId)}
      onOpen={() => openInitiative(card)}
      onCommunityClick={handleCommunityClick}
    />
  );

  return (
    <div className={`${cs.container} ${styles.wide}`}>
      <AppHeader
        title={t('home.title', 'Across your communities')}
        subtitle={t('home.subtitle', 'What people in your communities are working on now, from problems to mandates.')}
      />

      <main id="main" tabIndex={-1} className={styles.home}>
        {hasError && !isLoading && (
          <ErrorState
            compact
            className={styles.fullRow}
            title={t('feed.loadFailed', 'Some communities did not load.')}
            onRetry={retry}
          />
        )}
        {isLoading ? (
          <div className={styles.feedLoading}>
            <div className="loading-spinner-small" />
            <p>{t('home.loading', 'Loading what your communities are working on…')}</p>
          </div>
        ) : isEmpty && hasError ? null : isEmpty ? (
          <EmptyState
            className={styles.fullRow}
            icon={<Megaphone size={32} aria-hidden />}
            title={t('home.empty.title', 'Nothing here yet')}
            message={t('home.empty.body', 'Join or create a community. Its problems, solutions and votes will show here.')}
          />
        ) : (
          <>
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
                  <div className={styles.cards}>{cards.map(renderCard)}</div>
                </section>
              );
            })}

            {mandates.length > 0 && (
              <section className={`${styles.section} ${styles.mandates}`}>
                <div className={styles.sectionHeader}>
                  <h2 className={styles.sectionTitle}>
                    <ScrollText size={18} aria-hidden />
                    {t('home.mandates', 'Recent mandates')}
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
