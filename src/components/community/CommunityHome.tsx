import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useUrlExpandedSet } from '../../hooks/useUrlExpandedSet';
import { useAppSelector, useAppDispatch } from '../../store/hooks';
import { fetchCollaborations, fetchInitiativeStage } from '../../store/slices/communitiesSlice';
import { useContractSyncMany } from '../collaboration/flows/shared/useContractSync';
import { DEMO_COMMUNITIES } from '../../services/demo/fixtures/community';
import { displayNameFor } from '../../utils/displayName';
import { isDemoDataMode } from '../../services/dataMode';
import { communityAccess } from '../../services/contracts/glokiEngageCommunity';
import { useT } from '../../i18n';
import { formatTimeAgo } from '../../utils/formatTimeAgo';
import { isPilot } from '../../appMode';
import { createRoundPath } from '../../services/pilot/paths';
import { Card, Badge, Banner, Button, EmptyState } from '../shared';
import { useCommunityTrust } from '../../hooks/useCommunityTrust';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import CommunityCard from './CommunityCard';
import BallotPaperNotice from './BallotPaperNotice';
import { STAGE_META } from './stageMeta';
import ActivityCard from './ActivityCard';
import styles from './CommunityHome.module.scss';

const CommunityRounds = lazy(() => import('../pilot/home/CommunityRounds'));

interface SampleItem {
  id: string;
  title: string;
  description: string;
  stage: string;
  authorName: string;
  createdAt: number;
}

const NO_MEMBERS: string[] = [];

const SAMPLE_FEED: SampleItem[] = [
  { id: 's1', title: 'Access to Clean Drinking Water', description: 'Over 2 billion people lack safe drinking water globally.', stage: 'problem', authorName: 'Maria S.', createdAt: Date.now() - 3600000 },
  { id: 's2', title: 'Ocean Plastic Pollution', description: '8 million tons of plastic enter our oceans annually.', stage: 'problem', authorName: 'Lin W.', createdAt: Date.now() - 7200000 },
  { id: 's3', title: 'Antibiotic Resistance', description: 'Drug-resistant infections threaten global health security.', stage: 'proposals', authorName: 'Dr. Chen L.', createdAt: Date.now() - 86400000 },
  { id: 's4', title: 'Digital Privacy Standards', description: 'Personal data harvested at unprecedented scale.', stage: 'vote', authorName: 'Sam R.', createdAt: Date.now() - 172800000 },
  { id: 's5', title: 'Universal Climate Fund', description: 'Decentralized climate adaptation resources for communities.', stage: 'mandate', authorName: 'Elena V.', createdAt: Date.now() - 259200000 },
];

interface CommunityHomeProps {
  communityId: string;
  onOpenMenu: () => void;
  isDemo?: boolean;
}

// Communities joined in this page's life whose "you are in" note is still to be dismissed.
const joinedNotes = new Set<string>();

const CommunityHome: React.FC<CommunityHomeProps> = ({ communityId, onOpenMenu, isDemo }) => {
  const t = useT();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [searchParams] = useSearchParams();
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const {
    communityCollaborations,
    communityMembers,
    communityProperties,
    profiles,
    initiativeStages,
  } = useAppSelector((s) => s.communities);
  const trust = useCommunityTrust(communityId);
  const deepLinked = searchParams.get('initiative');
  // Expansion lives in the URL (S23) so it survives the discussion round-trip;
  // the `?initiative=` deep link seeds it below (idempotent add — StrictMode-safe).
  const { expandedIds, toggleExpanded, expand } = useUrlExpandedSet();
  useEffect(() => {
    if (deepLinked) expand(deepLinked);
  }, [deepLinked, expand]);
  const deepCardRef = useRef<HTMLDivElement | null>(null);
  const didFocusDeepLink = useRef(false);

  // One-shot "initiative created" confirmation (S18 W1, m3): the new card only
  // appears after its contract deploy resolves, which otherwise reads as silence.
  const location = useLocation();
  const [showCreated, setShowCreated] = useState(
    () => !!(location.state as { initiativeCreated?: boolean } | null)?.initiativeCreated,
  );
  // The same one-shot note after the community itself was made (CreateCommunityPage).
  const [showCommunityCreated, setShowCommunityCreated] = useState(
    () => !!(location.state as { created?: boolean } | null)?.created,
  );
  // And after joining (JoinCommunity), with what voting needs when the person is not verified yet.
  // Kept for the page's life, not in the history entry: the page can mount again while the
  // community loads after a join, and the entry's state is cleared on the first mount.
  const [showJoined, setShowJoined] = useState(() => {
    if ((location.state as { joined?: boolean } | null)?.joined) joinedNotes.add(communityId);
    return joinedNotes.has(communityId);
  });
  const dismissJoined = () => {
    joinedNotes.delete(communityId);
    setShowJoined(false);
  };
  const registry = useVerificationRegistry();
  const meKey = registry.me?.publicKey ?? '';
  // In a pilot round vouching is never a gate (docs/PILOT.md, decision 8), so nobody is told that voting needs it.
  const needsVerifying = !isPilot && !!meKey && !!registry.status?.contractId && !registry.isVerified(meKey);
  useEffect(() => {
    // Don't re-show on refresh. Only the router's own `usr` is cleared: wiping the whole
    // entry lost React Router's `idx`, and Back on later pages then went to Home.
    if (showCreated || showCommunityCreated || showJoined) window.history.replaceState({ ...window.history.state, usr: null }, '');
  }, [showCreated, showCommunityCreated, showJoined]);

  // Fetch collaborations if not already loaded. For a real gloki-engage
  // community, fetchCollaborations itself reads the community's own
  // get_initiatives refs and each one's details/roles (in parallel, since
  // they may live on different members' servers) and maps them into this
  // same Collaboration shape — so this one effect covers both cases.
  useEffect(() => {
    if (!serverUrl || !publicKey || communityCollaborations[communityId]) return;
    dispatch(fetchCollaborations({ serverUrl, publicKey, contractId: communityId }));
  }, [serverUrl, publicKey, communityId, communityCollaborations, dispatch]);

  const initiatives = useMemo(() => {
    const collabs = communityCollaborations[communityId] ?? [];
    return collabs
      .filter((c) => c.type === 'initiative')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [communityCollaborations, communityId]);

  // Open the tapped card *in focus*: when arriving via `?initiative=`, scroll the
  // matching (already-expanded) card into view and move keyboard focus to its
  // control — so a tapped Home/feed card lands on that item, not the feed top.
  useEffect(() => {
    if (!deepLinked || didFocusDeepLink.current) return;
    const el = deepCardRef.current;
    if (!el) return;
    didFocusDeepLink.current = true;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    // Focus the stable wrapper (tabIndex -1), not an inner control: the card
    // remounts when its stage resolves async (get_stage), which would drop focus
    // off an inner button. The wrapper survives that swap.
    el.focus({ preventScroll: true });
  }, [deepLinked, initiatives]);

  // Fetch each initiative's current stage into Redux (not local state): the
  // same initiativeStages slot is written by StageAdvanceBar on a successful
  // advance (set_stage), so keeping the read here on Redux too means an
  // advance updates every card showing this initiative immediately, instead
  // of leaving a locally-cached stage stuck at its pre-advance value.
  useEffect(() => {
    if (!serverUrl || !publicKey || initiatives.length === 0) return;
    initiatives.forEach((item) => {
      if (initiativeStages[item.id]) return;
      dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: item.id }));
    });
  }, [serverUrl, publicKey, initiatives, initiativeStages, dispatch]);

  // Re-read an initiative's stage whenever ANY write lands on it — including
  // a stage advance from someone else's client, which nothing else here would
  // otherwise ever notice (StageAdvanceBar only updates Redux for its OWN
  // advance). Never a direct refetch after our own action — purely reacting
  // to the contract_write SSE event, same principle as useContractSync.
  const initiativeIds = useMemo(() => initiatives.map((item) => item.id), [initiatives]);
  useContractSyncMany(initiativeIds, (changedId) => {
    if (serverUrl && publicKey) {
      dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: changedId }));
    }
  });

  // Who can read this community, for the line under its name. Real layer only (the demo layer
  // has no such answer); a community that does not answer shows no line.
  const demoLayer = isDemoDataMode();
  const [access, setAccess] = useState<{ id: string; value: 'members' | 'open' } | null>(null);
  useEffect(() => {
    if (demoLayer || !communityId) return;
    let cancelled = false;
    communityAccess(communityId).then(
      (a) => {
        if (!cancelled) setAccess({ id: communityId, value: a.membersOnly ? 'members' : 'open' });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [communityId, demoLayer]);

  const props = communityProperties[communityId] || {};
  // A sample community's mission and countries belong to the demo layer only: a real
  // community that happens to carry a sample's name borrows nothing from it.
  const fixture = demoLayer ? DEMO_COMMUNITIES.find((c) => c.name === props.name) : undefined;
  const members = Array.isArray(communityMembers[communityId]) ? communityMembers[communityId] : NO_MEMBERS;
  const memberCount = members.length;
  const isMember = !!publicKey && members.some((m) => m.toLowerCase() === publicKey.toLowerCase());

  // Presence: tally member countries from profiles; fall back to fixture
  // countries (flagship only) so the demo always shows the strip.
  const participation = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const pk of members) {
      const c = profiles[pk]?.country;
      if (c) counts[c] = (counts[c] ?? 0) + 1;
    }
    let list = Object.entries(counts).map(([code, participants]) => ({ code, participants }));
    if (list.length === 0 && fixture) {
      const per = Math.max(1, Math.round(memberCount / fixture.countries.length) || 1);
      list = fixture.countries.map((code) => ({ code, participants: per }));
    }
    return list;
  }, [members, profiles, fixture, memberCount]);

  // "Loading" means there is no list yet, never that one is being read again:
  // every write to the community contract reads it again, and swapping the cards
  // for a spinner then threw away whatever someone was typing inside them.
  // Undefined covers the moment before the first fetch too, so usingSampleData
  // below does not read it as "confirmed empty" and flash the mockup feed.
  const isLoadingInitiatives = communityCollaborations[communityId] === undefined;
  // The sample feed is onboarding decoration for the seeded demo communities
  // only — a real community with zero initiatives gets a genuine empty state
  // below, not fake example cards implying activity that doesn't exist.
  const usingSampleData = !isLoadingInitiatives && isDemo && initiatives.length === 0;
  const showEmptyState = !isLoadingInitiatives && !isDemo && initiatives.length === 0;

  return (
    <div className={styles.home}>
      <CommunityCard
        name={props.name || t('community.fallbackName', 'Community')}
        description={props.description}
        mission={fixture?.mission}
        memberCount={memberCount}
        participation={participation}
        isDemo={isDemo}
        access={access?.id === communityId ? access.value : undefined}
        onStartInitiative={() => navigate(isPilot ? createRoundPath(communityId) : `/community/${communityId}/create-initiative`)}
        onOpenMenu={onOpenMenu}
      />

      {/* The pilot build has rounds, and no pathway for a feed of issues. */}
      {isPilot ? <Suspense fallback={null}><CommunityRounds communityId={communityId} /></Suspense> : <div className={styles.feed}>
        {!isDemo && <BallotPaperNotice communityId={communityId} isMember={isMember} />}
        {showJoined && (
          <Banner
            tone="success"
            title={t('community.joined.title', 'You are in')}
            onDismiss={dismissJoined}
            dismissLabel={t('common.dismiss', 'Dismiss')}
            action={needsVerifying ? (
              <Button size="sm" variant="secondary" onClick={() => navigate('/identity/verification')}>
                {t('gate.getVerified', 'Get verified')}
              </Button>
            ) : undefined}
          >
            {needsVerifying
              ? t('community.joined.verify', 'You can read and write here now. To vote, you also need to be verified: people who know you vouch for you.')
              : t('community.joined.body', 'You can read and write here now.')}
          </Banner>
        )}
        {showCommunityCreated && (
          <Banner
            tone="success"
            onDismiss={() => setShowCommunityCreated(false)}
            dismissLabel={t('common.dismiss', 'Dismiss')}
          >
            {t('community.created', 'Your community is ready. You are its first member.')}
          </Banner>
        )}
        {showCreated && (
          <Banner
            tone="success"
            onDismiss={() => setShowCreated(false)}
            dismissLabel={t('common.dismiss', 'Dismiss')}
          >
            {t(
              'initiative.createdConfirmation',
              'Your issue is saved. It will show at the top of this list in a moment.',
            )}
          </Banner>
        )}
        <div className={styles.feedHeader}>
          <h2 className={styles.feedTitle}>{t('community.activityTitle', 'Issues in this community')}</h2>
          <p className={styles.feedDescription}>
            {t(
              'pathway.feed.fiveSteps',
              'Each issue moves through five steps: problem, causes, solutions, vote and mandate. The person who started it moves it from one step to the next.',
            )}
          </p>
        </div>

        {isLoadingInitiatives ? (
          <div className={styles.feedLoading}>
            <div className="loading-spinner-small" />
            <p>{t('community.activityLoading', 'Loading activity…')}</p>
          </div>
        ) : (
          <>
            {initiatives.map((item) => {
              const stage = initiativeStages[item.id] || 'problem';
              const authorProfile = item.author ? profiles[item.author] : undefined;
              // Inside "Started by {name}": a person with no public name reads "a member".
              const authorName = item.author ? displayNameFor(authorProfile, item.author, { midSentence: true }) : '';
              const hostServer = item.hostServer || serverUrl || 'local';
              const hostAgent = item.hostAgent || publicKey || 'local';

              return (
                <div
                  key={item.id}
                  ref={item.id === deepLinked ? deepCardRef : undefined}
                  tabIndex={item.id === deepLinked ? -1 : undefined}
                  className={styles.cardWrap}
                >
                  <ActivityCard
                    item={item}
                    communityId={communityId}
                    stage={stage}
                    authorName={authorName}
                    authorKey={item.author}
                    trustState={trust.trustOf(item.author || '')}
                    vouchCount={trust.vouchCountOf(item.author || '')}
                    hostServer={hostServer}
                    hostAgent={hostAgent}
                    expanded={expandedIds.has(item.id)}
                    onToggle={() => toggleExpanded(item.id)}
                    communityName={props.name}
                  />
                </div>
              );
            })}

            {showEmptyState && (
              <EmptyState
                icon={<Megaphone size={32} aria-hidden />}
                title={t('community.noInitiatives.title', 'No issues yet')}
                message={t(
                  'community.noInitiatives.body',
                  'Raise the first one. Name a problem this community should work on.',
                )}
                action={
                  isMember ? (
                    <Button variant="primary" onClick={() => navigate(`/community/${communityId}/create-initiative`)}>
                      {t('initiative.start', 'Start an issue')}
                    </Button>
                  ) : undefined
                }
              />
            )}

            {usingSampleData && (
              <>
                <div className={styles.sampleBanner}>
                  {t('community.sampleBanner', 'These are examples. Raise an issue to take part.')}
                </div>
                {SAMPLE_FEED.map((sample) => {
                  const meta = STAGE_META[sample.stage] || STAGE_META.problem;
                  const Icon = meta.icon;
                  return (
                    <Card key={sample.id} as="article" className={`${styles.card} ${styles.sampleCard}`}>
                      <div className={styles.cardHeader}>
                        <Badge tone="stage">
                          <span className={styles.badgeInner}>
                            <Icon size={12} />
                            {t(meta.labelKey, meta.labelDefault)}
                          </span>
                        </Badge>
                        <span className={styles.time}>{formatTimeAgo(t, sample.createdAt)}</span>
                      </div>
                      <h3 className={styles.cardTitle}>{sample.title}</h3>
                      <p className={styles.cardDesc}>{sample.description}</p>
                      <span className={styles.author}>{sample.authorName}</span>
                    </Card>
                  );
                })}
              </>
            )}
          </>
        )}
      </div>}
    </div>
  );
};

export default CommunityHome;
