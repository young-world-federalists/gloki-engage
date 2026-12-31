import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAppSelector, useAppDispatch } from '../../store/hooks';
import { fetchCollaborations, fetchInitiativeStage } from '../../store/slices/communitiesSlice';
import { useContractSyncMany } from '../collaboration/flows/shared/useContractSync';
import { DEMO_COMMUNITIES } from '../../services/demo/fixtures/community';
import { displayNameFor } from '../../utils/displayName';
import { isDemoDataMode } from '../../services/dataMode';
import { communityAccess, lostItsDescription, noticedLostDescription } from '../../services/contracts/glokiEngageCommunity';
import { sinceMembersVote } from '../../services/pathway/voters';
import { pathStage } from '../../services/pathway/shortPath';
import { MEMBERS_VOTE_FROM } from '../../services/pathway/decisions';
import { useI18n } from '../../i18n';
import { isPilot } from '../../appMode';
import { createRoundPath } from '../../services/pilot/paths';
import { Banner, Button, EmptyState, ErrorState } from '../shared';
import { useMemberList } from '../../hooks/useVoters';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import { useCloseWatch } from '../../hooks/useCloseWatch';
import type { Step } from '../../types/pathway';
import CommunityCard from './CommunityCard';
import BallotPaperNotice from './BallotPaperNotice';
import IssueCard from '../initiative/IssueCard';
import { stepOf } from '../initiative/IssueCard.facts';
import { useOldIssueLinks, type IssueLinkTarget } from '../initiative/IssueCard.links';
import { useFeedReturn } from '../initiative/IssueCard.scroll';
import styles from './CommunityHome.module.scss';

const CommunityRounds = lazy(() => import('../pilot/home/CommunityRounds'));

interface SampleItem {
  id: string;
  title: string;
  description: string;
  stage: Step;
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
  const { t, tn, locale } = useI18n();
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { serverUrl, publicKey } = useAppSelector((s) => s.user);
  const {
    communityCollaborations,
    collaborationsLoading,
    collaborationsMissing,
    communityProperties,
    profiles,
    initiativeStages,
    initiativeShort,
  } = useAppSelector((s) => s.communities);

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
  // And when its set-up, once cut short, was finished just now, without what the founder wrote.
  // Asked at each drawing, for this community: not at the first alone, which may have been of another.
  const [lateSeenFor, setLateSeenFor] = useState('');
  const setUpLate = lateSeenFor !== communityId && lostItsDescription(communityId);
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

  // From a click only: the effect above never asks again by itself for a list that did not arrive.
  const readIssuesAgain = () => {
    if (serverUrl && publicKey) dispatch(fetchCollaborations({ serverUrl, publicKey, contractId: communityId }));
  };

  const initiatives = useMemo(() => {
    const collabs = communityCollaborations[communityId] ?? [];
    return collabs
      .filter((c) => c.type === 'initiative')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [communityCollaborations, communityId]);

  // Fetch each initiative's current stage into Redux (not local state): the
  // same initiativeStages slot is written by the issue page on a successful
  // move (MoveOnPanel, StartVoteSheet), so keeping the read here on Redux too means an
  // advance updates every card showing this initiative immediately, instead
  // of leaving a locally-cached stage stuck at its pre-advance value.
  // A stage held without the issue's steps (a move made on its page writes the stage alone) is asked for
  // again, once: this effect runs at every change, and an issue whose properties fail must not loop.
  const askedSteps = useRef(new Set<string>());
  useEffect(() => {
    if (!serverUrl || !publicKey || initiatives.length === 0) return;
    initiatives.forEach((item) => {
      const stage = initiativeStages[item.id];
      if (stage) {
        if (stage === '_unknown' || initiativeShort[item.id] !== undefined || askedSteps.current.has(item.id)) return;
      }
      askedSteps.current.add(item.id);
      dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: item.id }));
    });
  }, [serverUrl, publicKey, initiatives, initiativeStages, initiativeShort, dispatch]);

  // Re-read an initiative's stage whenever ANY write lands on it — including
  // a stage advance from someone else's client, which nothing else here would
  // otherwise ever notice (the issue page only updates Redux for its OWN
  // move). Never a direct refetch after our own action — purely reacting
  // to the contract_write SSE event, same principle as useContractSync.
  const initiativeIds = useMemo(() => initiatives.map((item) => item.id), [initiatives]);
  useContractSyncMany(initiativeIds, (changedId) => {
    if (serverUrl && publicKey) {
      dispatch(fetchInitiativeStage({ serverUrl, publicKey, initiativeId: changedId }));
    }
  });

  // No write lands on an issue when its vote closes: that moment is watched for.
  useCloseWatch(initiativeIds);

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

  // In a members-only community from since the members' vote, every member votes: no word about being
  // verified. An older one still holds issues that ask for it, and an unread kind changes nothing.
  const createdAt = communityProperties[communityId]?.createdAt;
  const membersOnlyHere = !demoLayer && access?.id === communityId && access.value === 'members';
  const membersVote = membersOnlyHere
    && typeof createdAt === 'number' && createdAt > 0 && sinceMembersVote(new Date(createdAt).toISOString());
  const sayVerify = needsVerifying && !membersVote;
  const [ruleInForce] = useState(() => sinceMembersVote(new Date().toISOString()));

  const props = communityProperties[communityId] || {};
  // A sample community's mission and countries belong to the demo layer only: a real
  // community that happens to carry a sample's name borrows nothing from it.
  const fixture = demoLayer ? DEMO_COMMUNITIES.find((c) => c.name === props.name) : undefined;
  // null until the list was read: that is not a community without members.
  const { members: listed, state: listState, reload: readMembersAgain } = useMemberList(communityId);
  const members = listed ?? NO_MEMBERS;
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
  const listRead = communityCollaborations[communityId] !== undefined;
  // Asked for, no longer being read and still not there: the read failed (as in useAllInitiatives).
  const listFailed = !listRead && collaborationsLoading[communityId] === false;
  const isLoadingInitiatives = !listRead && !listFailed;
  // Issues the community lists that did not answer: said, so that nobody takes the list for the whole.
  const away = collaborationsMissing[communityId]?.length ?? 0;
  // The sample feed is onboarding decoration for the seeded demo communities
  // only — a real community with zero initiatives gets a genuine empty state
  // below, not fake example cards implying activity that doesn't exist.
  const usingSampleData = listRead && isDemo && initiatives.length === 0;
  const showEmptyState = listRead && away === 0 && !isDemo && initiatives.length === 0;

  // Old links that opened a card here (`?initiative=X`, `?open=X`) go on to the issue's page.
  const linkTarget = useCallback(
    (issueId: string): IssueLinkTarget | null => {
      const item = initiatives.find((i) => i.id === issueId);
      return item
        ? {
            issueId: item.id,
            communityId,
            host: item.hostServer || serverUrl || 'local',
            agent: item.hostAgent || publicKey || 'local',
            title: item.title,
            text: item.description ?? '',
            createdAt: item.createdAt,
          }
        : null;
    },
    [initiatives, communityId, serverUrl, publicKey],
  );
  useOldIssueLinks(linkTarget, listRead && away === 0);
  // Back from an issue lands on its card, where it was on the screen.
  useFeedReturn(listRead);

  return (
    <div className={styles.home}>
      <CommunityCard
        name={props.name || t('community.fallbackName', 'Community')}
        description={props.description}
        mission={fixture?.mission}
        memberCount={listed ? memberCount : null}
        membersLoading={listState === 'loading'}
        participation={participation}
        isDemo={isDemo}
        access={access?.id === communityId ? access.value : undefined}
        onStartInitiative={() => navigate(isPilot ? createRoundPath(communityId) : `/community/${communityId}/create-initiative`)}
        onOpenMenu={onOpenMenu}
      />
      {!listed && listState === 'unread' && (
        <ErrorState
          message={t('members.loadFailed', 'The member list did not load. Check your connection and try again.')}
          onRetry={() => void readMembersAgain()}
        />
      )}

      {/* The pilot build has rounds, and no pathway for a feed of issues. */}
      {isPilot ? <Suspense fallback={null}><CommunityRounds communityId={communityId} /></Suspense> : <div className={styles.feed}>
        {!isDemo && <BallotPaperNotice communityId={communityId} isMember={isMember} />}
        {showJoined && (
          <Banner
            tone="success"
            title={t('community.joined.title', 'You are in')}
            onDismiss={dismissJoined}
            dismissLabel={t('common.dismiss', 'Dismiss')}
            action={sayVerify ? (
              <Button size="sm" variant="secondary" onClick={() => navigate('/identity/verification')}>
                {t('gate.getVerified', 'Get verified')}
              </Button>
            ) : undefined}
          >
            {sayVerify
              ? membersOnlyHere && ruleInForce
                ? t('council.a.joinedOlder', 'You can read and write here now. To vote on issues raised here before {date}, you also need to be verified: people who know you vouch for you.', {
                    date: new Date(MEMBERS_VOTE_FROM).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }),
                  })
                : t('community.joined.verify', 'You can read and write here now. To vote, you also need to be verified: people who know you vouch for you.')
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
        {setUpLate && (
          <Banner
            tone="info"
            onDismiss={() => {
              noticedLostDescription(communityId);
              setLateSeenFor(communityId);
            }}
            dismissLabel={t('common.dismiss', 'Dismiss')}
          >
            {t('community.unfinished.done', 'Creating this community was cut short. It is finished now. If you wrote a description, it was not kept.')}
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
              'council.p.general.issue',
              'A new issue has three steps: problem, solutions and vote. Then comes a result that people can agree with, pledge to act on and post updates under. The person who started the issue moves it on.',
            )}
          </p>
        </div>

        {isLoadingInitiatives ? (
          <div className={styles.feedLoading}>
            <div className="loading-spinner-small" />
            <p>{t('community.activityLoading', 'Loading activity…')}</p>
          </div>
        ) : listFailed ? (
          <ErrorState
            title={t('council.p.general.issuesFailed', 'The issues in this community did not load.')}
            onRetry={readIssuesAgain}
          />
        ) : (
          <>
            {away > 0 && (
              <Banner
                action={(
                  <Button size="sm" variant="secondary" loading={collaborationsLoading[communityId]} onClick={readIssuesAgain}>
                    {t('common.retry', 'Try again')}
                  </Button>
                )}
              >
                {tn('council.p.general.issuesAway', away, {
                  one: '{n} issue could not be reached just now, so it is missing from this list.',
                  other: '{n} issues could not be reached just now, so they are missing from this list.',
                })}
              </Banner>
            )}
            {initiatives.length > 0 && (
              <ul className={styles.cards} role="list">
                {initiatives.map((item) => {
                  // The list's stage, read for each issue and again on its writes; unknown until then.
                  const step = stepOf(initiativeStages[item.id]);
                  // Three steps, five, or not known (then the card names the step without a number).
                  const short = initiativeShort[item.id] ?? null;
                  const authorProfile = item.author ? profiles[item.author] : undefined;
                  return (
                    <li key={item.id}>
                      <IssueCard
                        issueId={item.id}
                        communityId={communityId}
                        host={item.hostServer || serverUrl || 'local'}
                        agent={item.hostAgent || publicKey || 'local'}
                        title={item.title}
                        text={item.description ?? ''}
                        stage={pathStage(step ?? 'problem', short === true)}
                        short={short}
                        stepKnown={step !== null}
                        meta={item.author ? displayNameFor(authorProfile, item.author, { locale, midSentence: true }) : ''}
                        createdAt={item.createdAt}
                      />
                    </li>
                  );
                })}
              </ul>
            )}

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
                <ul className={styles.cards} role="list">
                  {SAMPLE_FEED.map((sample) => (
                    <li key={sample.id}>
                      <IssueCard
                        sample
                        issueId={sample.id}
                        communityId={communityId}
                        host=""
                        agent=""
                        title={sample.title}
                        text={sample.description}
                        stage={sample.stage}
                        meta={sample.authorName}
                        createdAt={sample.createdAt}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>}
    </div>
  );
};

export default CommunityHome;
