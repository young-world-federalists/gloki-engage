import React, { useMemo, useEffect, useRef, useState, useCallback, Suspense, lazy } from 'react';
import { Routes, Route, useParams, useNavigate, Navigate, useLocation, matchPath } from 'react-router-dom';
import { Home, Users2, MessageSquare, Users, Coins, Share2, UserPlus, ArrowLeft, PlusCircle, Shield, Link2, RotateCcw, Settings, PenLine } from 'lucide-react';
import { SlideOutMenu, Button, type SlideOutMenuItem } from '../components/shared';
import AppHeader from '../components/AppHeader';
import { useT } from '../i18n';
import { isPilot } from '../appMode';
import { DEMO_ONLY_SECTIONS, hasCommunitySection } from '../features';
import { communitiesForMode, setDemoDataMode } from '../services/dataMode';
import { useDemoMode } from '../hooks/useDemoMode';
import { useInvitation } from '../hooks/useInvitation';
import { TwoStatePage, RealOnlyPage, DemoOnlyPage } from '../components/shared';
import { isGlokiEngageCommunityContract } from '../services/contracts/glokiEngageCommunity';
import { resetDemoCommunity } from '../services/demo/seedDemoCommunity';
import { buildDemoShareLink } from '../services/demo/demoUrlShare';
import { useAppSelector, useAppDispatch } from '../store/hooks';
import ErrorBoundary from '../components/shared/ErrorBoundary';
import { fetchCommunityProperties, fetchGlokiEngageCommunityDetails, fetchCommunityMembers, fetchCollaborations, fetchCommunityActiveMembers } from '../store/slices/communitiesSlice';
import { recordActivity } from '../services/contracts/community';
import { eventStreamService } from '../services/eventStream';
import type { BlockchainEvent } from '../services/eventStream';
import styles from './CommunityView.module.scss';
import { useAlert } from '../components/shared/useAlert';

const CollabList = lazy(() => import('../components/community/CollabList'));
const Members = lazy(() => import('../components/community/Members'));
const Currency = lazy(() => import('../components/community/Currency'));
const ChatTopicList = lazy(() => import('../components/community/chat/ChatTopicList'));
const ChatTopic = lazy(() => import('../components/community/chat/ChatTopic'));
const CollaborationPage = lazy(() => import('./collaboration/CollaborationPage'));
const IdentityTrust = lazy(() => import('../components/community/IdentityTrust'));
const CreateInitiativePage = lazy(() => import('./CreateInitiativePage'));
const CommunitySettings = lazy(() => import('../components/community/CommunitySettings'));
const WriteTogetherPage = lazy(() => import('../components/community/writeTogether/WriteTogetherPage'));
import CommunityHome from '../components/community/CommunityHome';
import UnfinishedCommunity from '../components/community/UnfinishedCommunity';
import CommunityNotOpened, { type NotOpenedReason } from '../components/community/CommunityNotOpened';
import { visitVia } from '../components/community/visit';
import { fetchContracts } from '../store/slices/userSlice';
import { inviteMessage } from '../utils/inviteMessage';
import { INVITATION_HOURS, withdrawInvitation } from '../services/contracts/glokiEngageCommunity';
import { errorKind, failureText, reportError } from '../services/errorText';
import PageUnreachable from './PageUnreachable';

// ─── Collab page wrapper ────────────────────
const CollabPage: React.FC<{ communityId: string }> = ({ communityId }) => {
  const navigate = useNavigate();
  const t = useT();
  const { collabId } = useParams<{ collabId: string }>();
  const { communityCollaborations } = useAppSelector((s) => s.communities);

  const collabsLoaded = Array.isArray(communityCollaborations[communityId]);
  const collabs = communityCollaborations[communityId] ?? [];
  const collab = collabs.find((c) => c.id === collabId);

  if (!collabId) {
    return (
      <div className={styles.loadingState}>
        <p>{t('collab.missingId', 'This link is not complete. Ask for it again.')}</p>
        <button onClick={() => navigate(`/community/${communityId}/collab`)}>{t('collab.backToCollabs', 'Back to workspaces')}</button>
      </div>
    );
  }

  if (collabsLoaded && !collab) {
    return (
      <div className={styles.loadingState}>
        <p>{t('collab.notInCommunity', "This workspace did not open. It may still be loading, or it may belong to another community.")}</p>
        <button onClick={() => navigate(`/community/${communityId}/collab`)}>{t('collab.backToCollabs', 'Back to workspaces')}</button>
      </div>
    );
  }

  return (
    <Suspense fallback={<div className={styles.loadingState}><p>{t('collab.loading', 'Loading workspace…')}</p></div>}>
      <CollaborationPage
        type="collab"
        collaborationId={collabId}
        communityId={communityId}
      />
    </Suspense>
  );
};

// S23 — per-section header config. Each community mini-app renders its title +
// intro in the AppHeader title block (one box: h1 = section title, subtitle =
// community name · section intro) instead of an in-content header.
// [i18n key, English default] pairs; the copy is unchanged from the old headers.
const SECTION_HEADS: Record<string, { title: [string, string]; subtitle?: [string, string] }> = {
  collab: {
    title: ['collab.listTitle', 'Shared workspaces'],
    subtitle: ['collab.listSubtitle', 'Discuss, share out roles and get things done.'],
  },
  chat: {
    title: ['chat.title', 'Chat'],
    subtitle: ['chat.intro', 'Talk about anything with your community.'],
  },
  members: {
    title: ['members.title', 'Members'],
    subtitle: ['members.intro', 'People in this community.'],
  },
  currency: {
    title: ['funds.title', 'Community funds'],
    subtitle: ['funds.subtitle', 'See the community’s points and share them out.'],
  },
  identity: {
    title: ['identityTrust.title', 'Who is verified'],
    subtitle: ['identityTrust.intro', "Verified people who know you confirm that you are a real person. This is called vouching. It needs no ID papers and no face scan."],
  },
  settings: {
    title: ['settings.title', 'Community settings'],
    subtitle: ['settings.lead', 'Choose who can take part at each stage.'],
  },
  'write-together': {
    title: ['writeTogether.title', 'Write together'],
    subtitle: ['writeTogether.subtitle', 'Write a problem or solution with others, then post it to the community.'],
  },
  'create-initiative': {
    title: ['initiative.start', 'Start an issue'],
  },
};

// A section the main site does not show (src/features.ts): its address leads to the community's home there.
function Section({ name, children }: { name: string; children: React.ReactElement }) {
  const { communityId } = useParams();
  return hasCommunitySection(name) ? children : <Navigate to={`/community/${communityId}`} replace />;
}

// Community sub-pages that exist only on the real network (RealOnlyPage). A demo community's menus leave them out.
const REAL_ONLY_SUB_PAGES = new Set(['identity']);

// A community's id on an ibc-go node: 32 bytes as hex. Anything else in its place leads to no community.
const COMMUNITY_ID = /^0x[0-9a-fA-F]{64}$/;

// ─── Main community view ─────────────────────
const CommunityView: React.FC = () => {
  const { communityId } = useParams<{ communityId: string }>();
  const navigate = useNavigate();
  const t = useT();
  const { showAlert, showConfirm, alertElement } = useAlert();
  const location = useLocation();
  const { contracts, publicKey, serverUrl, error: listError } = useAppSelector((state) => state.user);
  const inviterName = useAppSelector((state) => state.user.digitalAgentProfile?.displayName?.trim().split(/\s+/)[0] ?? '');
  const { communityProperties = {}, communityMembers = {}, communityCollaborations = {} } = useAppSelector((state) => state.communities);
  const [showMenu, setShowMenu] = useState(false);
  const dispatch = useAppDispatch();

  // The page's data layer (docs/DEMO_MODE.md): the flag decides, except on the
  // sub-pages that exist only for real, which ignore it. Set while rendering,
  // before any effect below reads a contract. The community is looked up in
  // that layer only — an id from the other one is "not found".
  const subPage = location.pathname.split('/')[3] ?? '';
  const flag = useDemoMode();
  const isDemo = flag && !REAL_ONLY_SUB_PAGES.has(subPage);
  setDemoDataMode(isDemo);
  const invitation = useInvitation(communityId ?? '', !isDemo && !!publicKey);
  const contract = useMemo(
    () => communitiesForMode(contracts, isDemo).find((c) => c.id === communityId),
    [contracts, communityId, isDemo],
  );
  // Memoized: a bare `|| {}` is a new object each render, so the fetch effect
  // below re-ran on every render while properties were missing (a failed read
  // cost ~10 get_properties calls instead of ~4).
  const props = useMemo(
    () => (contract ? communityProperties[contract.id] || {} : null),
    [contract, communityProperties],
  );
  // Missing properties are read once per community; until that read settles
  // the page shows "Loading", after it (still missing) "not found".
  const needsProps = !!communityId && (!props || Object.keys(props).length === 0) && !!publicKey && !!serverUrl;
  const [propsReadFor, setPropsReadFor] = useState<string | null>(null);
  // Read again once the community shows up in the person's list: a page opened the moment they
  // joined can come before the list has it, and that first read goes the wrong way. A refused read
  // is tried a few more times: a node that has just joined answers from the history it has
  // replayed so far, and may not have reached the let-in yet.
  const [propsTry, setPropsTry] = useState(0);
  const propsTries = useRef<{ id: string; n: number }>({ id: '', n: 0 });
  const propsInFlight = useRef('');
  const propsKey = `${communityId}|${contract ? 'listed' : 'unlisted'}|${propsTry}`;
  // Opened by the join itself: the person's node can take half a minute to catch up.
  const justJoined = !!(location.state as { joined?: boolean } | null)?.joined;
  const fetching = needsProps && propsReadFor !== propsKey;
  // Why the last read of the community's details failed, for the words of a page that did not open.
  const [propsError, setPropsError] = useState<{ id: string; error: unknown } | null>(null);

  const handleContractWrite = useCallback(
    (event: BlockchainEvent) => {
      if (communityId && event.contract === communityId && publicKey && serverUrl) {
        dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
        dispatch(fetchCollaborations({ serverUrl, publicKey, contractId: communityId }));
      }
    },
    [communityId, publicKey, serverUrl, dispatch],
  );

  useEffect(() => {
    if (!communityId) return;

    // Landing directly on this URL (refresh, or a shared link) — Redux state
    // is empty and nothing upstream (e.g. Communities.tsx's own list-page
    // prefetch) has populated communityProperties yet, so fetch it here.
    // Real gloki-engage communities have no `get_properties` method (only
    // Communities.tsx's fetchGlokiEngageCommunityDetails/`get_details` reads
    // them correctly) — calling the demo-era fetchCommunityProperties on one
    // fails silently and leaves this page stuck on "Community not found"
    // forever, even though the community and its contract are both real.
    // One read per try: the effect runs again on other changes while a read is out.
    if (fetching && publicKey && serverUrl && propsInFlight.current !== propsKey) {
      propsInFlight.current = propsKey;
      const fetchProperties = contract && isGlokiEngageCommunityContract(contract)
        ? dispatch(fetchGlokiEngageCommunityDetails({ contractId: communityId, serverUrl, publicKey }))
        : dispatch(fetchCommunityProperties({ contractId: communityId, serverUrl, publicKey }));
      void fetchProperties.then((result) => {
        if (propsTries.current.id !== communityId) propsTries.current = { id: communityId, n: 0 };
        const n = propsTries.current.n;
        if (result.type.endsWith('/rejected') && n < (justJoined ? 14 : 2)) {
          propsTries.current.n = n + 1;
          window.setTimeout(() => setPropsTry((k) => k + 1), Math.min(1000 * (n + 1), 3000));
          return;
        }
        // The store carries an error as a plain object: an Error again, for errorKind.
        const failed = 'error' in result && result.error
          ? Object.assign(new Error(result.error.message ?? ''), { code: result.error.code })
          : null;
        setPropsError(failed ? { id: communityId, error: failed } : null);
        setPropsReadFor(propsKey);
      });
    }

    if (publicKey && serverUrl && communityId && !communityMembers[communityId]) {
      dispatch(fetchCommunityMembers({ serverUrl, publicKey, contractId: communityId }));
    }

    eventStreamService.addEventListener('contract_write', handleContractWrite);
    return () => {
      eventStreamService.removeEventListener('contract_write', handleContractWrite);
    };
  }, [communityId, fetching, contract, propsKey, justJoined, dispatch, publicKey, serverUrl, communityMembers, handleContractWrite]);

  // Record user activity + fetch active-member count on community entry.
  // Old communities lack `record_activity` / `get_active_members`; both fall back silently.
  useEffect(() => {
    if (!serverUrl || !publicKey || !communityId) return;
    recordActivity(serverUrl, publicKey, communityId).catch(() => { /* old community — silent */ });
    dispatch(fetchCommunityActiveMembers({ serverUrl, publicKey, contractId: communityId }));
  }, [serverUrl, publicKey, communityId, dispatch]);

  // After every hook, so hook order never depends on the route param.
  const invalidPage = (
    <div className={styles.page}>
      <AppHeader title={t('community.invalid.title', 'This link is not complete')} />
      <main id="main" tabIndex={-1} className={styles.body}>
        <div className={styles.pageNote}>
          <p>{t('community.invalid.body', 'It does not name a community. Ask for the link again, or pick a community from your list.')}</p>
          <Button variant="primary" onClick={() => navigate('/identity/communities')}>
            {t('community.notFound.back', 'Go to your communities')}
          </Button>
        </div>
      </main>
    </div>
  );
  if (!communityId) return invalidPage;

  // Loading / not-found stay inside the page model: the AppHeader banner and
  // the `main#main` skip-link target render on EVERY branch (S16 audit: the
  // bare error card left the page with no banner, no main and no h1).
  const loadingPage = (
    <div className={styles.page}>
      <AppHeader />
      <main id="main" tabIndex={-1}>
        <div className={styles.loadingState}>
          <div className={styles.spinner} />
          <p>{t('community.loading', 'Loading community…')}</p>
        </div>
      </main>
    </div>
  );
  if (fetching) return loadingPage;

  if (!contract || !props || !props.name) {
    // Read again from the start: the tries above count anew.
    const readAgain = () => {
      propsTries.current = { id: communityId, n: 0 };
      setPropsError(null);
      setPropsTry((n) => n + 1);
    };
    // How far the app knows why (CommunityNotOpened): the address alone names no node.
    const lastError = propsError?.id === communityId ? propsError.error : undefined;
    const reason: NotOpenedReason = !contract
      ? { kind: 'notHeld', via: visitVia(location.state) }
      : contract.role === 'guest'
        ? { kind: 'guest' }
        : lastError !== undefined && errorKind(lastError) === 'refused'
          ? { kind: 'refused' }
          : { kind: 'unread', error: lastError };
    const notOpenedPage = (
      <CommunityNotOpened
        communityId={communityId}
        reason={reason}
        onRetry={readAgain}
        loading={loadingPage}
      />
    );
    // An id from the demo layer on a real page, or the other way round, is only "not found" (docs/DEMO_MODE.md).
    const notFoundPage = (
      <div className={styles.page}>
        <AppHeader title={t('community.notFound.title', 'We could not open this community')} />
        <main id="main" tabIndex={-1} className={styles.body}>
          <div className={styles.pageNote}>
            <p>{t('community.notFound.body', "It may still be loading, or the link may be wrong. Reload the page, or go back and open it from your list.")}</p>
            <Button variant="primary" onClick={() => navigate('/identity/communities')}>
              {t('community.notFound.back', 'Go to your communities')}
            </Button>
          </div>
        </main>
      </div>
    );
    if (isDemo) return notFoundPage;
    // Not a contract's id at all: the address leads to no community.
    if (!COMMUNITY_ID.test(communityId)) return invalidPage;
    // The person's list of communities did not arrive: nobody knows whether they hold it.
    if (!contract && listError) {
      return <PageUnreachable error={new Error(listError)} onRetry={() => void dispatch(fetchContracts())} />;
    }
    if (!contract || contract.role === 'guest') return notOpenedPage;
    return (
      <UnfinishedCommunity
        key={communityId}
        communityId={communityId}
        onFinished={() => setPropsTry((n) => n + 1)}
        loading={loadingPage}
        otherwise={notOpenedPage}
      />
    );
  }

  const handleShareDemoLink = async () => {
    try {
      const link = await buildDemoShareLink();
      await navigator.clipboard.writeText(link);
      showAlert(
        t('community.demoLinkCopiedBody', 'Anyone who opens this link will land on this populated demo.'),
        { title: t('community.demoLinkCopiedTitle', 'Demo link copied') },
      );
    } catch (err) {
      console.error('[CommunityView] Failed to build demo share link:', err);
      showAlert(t('error.generic', 'That did not go through. Try again.'));
    }
    setShowMenu(false);
  };

  // The JSON JoinCommunity accepts: the sharer's node and agent (the joiner
  // joins through them) and the community contract id — the same credentials
  // the Share panel shows.
  const handleShareJoinCredentials = async () => {
    // Nobody can join a demo community: what can be sent is the demo itself. The network is not asked about it.
    if (isDemo) return handleShareDemoLink();
    setShowMenu(false);
    const credentials = {
      server: serverUrl || '',
      agent: publicKey || '',
      contract: communityId,
    };
    let extras = invitation.ready;
    if (!extras) {
      // A members-only community: the invitation is this member's approval of one person, so their
      // node asks them now. Then the copy needs a fresh press.
      try {
        extras = await invitation.prepare();
      } catch (err) {
        // Closing the node's window is a choice, not a failure.
        if (['declined', 'windowClosed'].includes(errorKind(err))) return;
        reportError('CommunityView.invite', err);
        showAlert(failureText(err, t, (error) => t('community.inviteFailed', 'The invitation was not made. {error}', { error })));
        return;
      }
      if (extras.key || extras.edition === 1) {
        const copy = await showConfirm(
          extras.key
            ? t('community.inviteKeyBody', 'This invitation lets in one person, who joins without waiting for you. Send it only to them. It works for {n} hours. Make a new one for each person. While it is open, anyone who gets hold of the link can see which accounts are members here and which servers they use, but not their names, posts or votes.', { n: INVITATION_HOURS })
            : extras.door
              ? t('community.inviteReadyBody', 'Your invitation is ready. People who open it and press Join will show up in your menu for you to let in.')
              : t('community.inviteNoDoorBody', 'Your invitation is ready. The people you invite will send you a link to be let in.'),
          { title: t('community.inviteReadyTitle', 'Invitation ready'), confirmLabel: t('share.copy', 'Copy the invitation') },
        );
        if (!copy) {
          // Nobody has this link, so nothing should answer to it.
          if (extras.key) void withdrawInvitation(communityId, extras.key).catch((err) => console.warn('[CommunityView] unused invitation left open:', err));
          return;
        }
      }
    }
    const message = inviteMessage(t, { ...credentials, name: props?.name ?? '', by: inviterName, ...extras }, INVITATION_HOURS);
    // Not copied: this same invitation is shown to copy by hand, and tried again from there. It is
    // kept nowhere but in this dialog, and pressing "Share" afterwards makes a new one.
    for (;;) {
      try {
        await navigator.clipboard.writeText(message);
        break;
      } catch (err) {
        console.error('[CommunityView] the invitation was not copied:', err instanceof Error ? err.name : 'unknown');
      }
      const again = await showConfirm(
        <>
          <p>{t('community.copyByHand', 'Select the text below and copy it yourself, or try again.')}</p>
          <p className={styles.byHand} dir="auto">{message}</p>
        </>,
        {
          title: t('community.copyFailedTitle', 'The invitation was not copied'),
          confirmLabel: t('common.retry', 'Try again'),
          cancelLabel: t('common.close', 'Close'),
        },
      );
      if (!again) return;
    }
    showAlert(
      t('community.joinLinkCopiedBody', 'Paste it in WhatsApp or an email to the person you want to invite. They open the link and press Join.'),
      { title: t('community.joinCopiedTitle', 'Invitation copied') },
    );
  };

  const handleResetDemo = async () => {
    if (!publicKey) return;
    // Close the menu BEFORE the confirm opens: both overlays sit on the modal
    // layer (z-index 1000), so never let them coexist — stacking would rest on
    // DOM order and one Escape press would dismiss both.
    setShowMenu(false);
    const ok = await showConfirm(
      t('community.resetBody', 'This wipes all demo interactions and restores the seeded state.'),
      {
        title: t('community.resetTitle', 'Reset demo?'),
        confirmLabel: t('community.resetConfirm', 'Reset'),
        destructive: true,
      },
    );
    if (!ok) return;
    resetDemoCommunity(communityId, publicKey);
    window.location.reload();
  };

  // Run an action, then close the menu. (The demo handlers close themselves.)
  const closeAfter = (fn: () => void) => () => {
    fn();
    setShowMenu(false);
  };

  // Pilot: only what works on the network and belongs to a round's community. People are invited from the round's own page.
  const PILOT_HIDDEN = new Set(['create-initiative', 'write-together', 'collab', 'chat', 'currency', 'settings', 'share', 'invite', 'share-demo', 'reset-demo']);
  const menuItems = ([
    { key: 'home', icon: Home, label: isPilot ? t('pilot.shared.menu.round', 'Your round') : t('community.menu.home', 'Problems'), onClick: closeAfter(() => navigate('/')) },
    { key: 'create-initiative', icon: PlusCircle, label: t('initiative.start', 'Start an issue'), onClick: closeAfter(() => navigate(`/community/${communityId}/create-initiative`)) },
    { key: 'write-together', icon: PenLine, label: t('community.menu.writeTogether', 'Write together'), onClick: closeAfter(() => navigate(`/community/${communityId}/write-together`)) },
    { key: 'collab', icon: Users2, label: t('community.menu.collab', 'Shared workspaces'), onClick: closeAfter(() => navigate(`/community/${communityId}/collab`)), dividerBefore: true },
    { key: 'chat', icon: MessageSquare, label: t('community.menu.chat', 'Chat'), onClick: closeAfter(() => navigate(`/community/${communityId}/chat`)) },
    { key: 'currency', icon: Coins, label: t('community.menu.funds', 'Community funds'), onClick: closeAfter(() => navigate(`/community/${communityId}/currency`)) },
    { key: 'members', icon: Users, label: t('community.menu.members', 'Members'), onClick: closeAfter(() => navigate(`/community/${communityId}/members`)) },
    { key: 'identity', icon: Shield, label: t('community.menu.identity', 'Who is verified'), onClick: closeAfter(() => navigate(`/community/${communityId}/identity`)) },
    { key: 'settings', icon: Settings, label: t('community.menu.settings', 'Settings'), onClick: closeAfter(() => navigate(`/community/${communityId}/settings`)) },
    { key: 'share', icon: Share2, label: t('community.menu.share', 'Copy an invitation'), onClick: () => void handleShareJoinCredentials(), dividerBefore: true },
    { key: 'invite', icon: UserPlus, label: t('community.menu.invite', 'Invite members'), onClick: closeAfter(() => navigate(`/community/${communityId}/members`)) },
    ...(isDemo
      ? [
          { key: 'share-demo', icon: Link2, label: t('community.menu.shareDemo', 'Copy demo link'), onClick: handleShareDemoLink, dividerBefore: true } as SlideOutMenuItem,
          { key: 'reset-demo', icon: RotateCcw, label: t('community.menu.resetDemo', 'Reset the demo'), onClick: handleResetDemo } as SlideOutMenuItem,
        ]
      : []),
    { key: 'leave', icon: ArrowLeft, label: t('community.menu.leave', 'Back to my communities'), onClick: closeAfter(() => navigate('/identity/communities')) },
  ] as SlideOutMenuItem[]).filter((item) => (isDemo ? !REAL_ONLY_SUB_PAGES.has(item.key) : !DEMO_ONLY_SECTIONS.has(item.key)) && !(isPilot && PILOT_HIDDEN.has(item.key)) && hasCommunitySection(item.key));

  // S23 — universal back for the community area: pop in-app history when it
  // exists (matches the hardware back), else fall back one level up the hierarchy.
  const backTo = (fallback: string) => () => {
    if (location.key !== 'default') navigate(-1);
    else navigate(fallback);
  };

  // Derive the active section + deep views from the URL; the header renders
  // outside <Routes>, so it can't read route params directly.
  const section = matchPath({ path: '/community/:cid/:section', end: false }, location.pathname)?.params.section;
  const collabId = matchPath('/community/:cid/collab/:collabId', location.pathname)?.params.collabId;
  const inChatTopic = !!matchPath('/community/:cid/chat/:topicId', location.pathname);
  const sectionHead = section ? SECTION_HEADS[section] : undefined;
  const collabTitle = collabId
    ? communityCollaborations[communityId]?.find((c) => c.id === collabId)?.title || t('collab.defaultTitle', 'Workspace')
    : undefined;

  const header = sectionHead ? (
    <AppHeader
      showBack
      onBack={backTo(
        collabId ? `/community/${communityId}/collab`
        : inChatTopic ? `/community/${communityId}/chat`
        : `/community/${communityId}`,
      )}
      title={collabTitle ?? t(...sectionHead.title)}
      // The community's name goes in the line under the title, not in a label
      // above it (22 Dec 2026). The intro follows it on the section's list
      // page only, not on its deep views.
      subtitle={collabId || inChatTopic || !sectionHead.subtitle
        ? props.name
        : <>{props.name} · {t(...sectionHead.subtitle)}</>}
    />
  ) : (
    // Community home — the community name is the page's single <h1>, kept for
    // assistive tech but hidden on screen (the community card shows it visibly).
    <AppHeader showBack onBack={backTo('/')} title={props.name} titleVisuallyHidden />
  );

  const sectionError = t('community.sectionError', 'This part of the page did not load. Try again.');

  return (
    <div className={styles.page}>
      {header}

      {/* Slide-out community menu — opens from the right via CommunityCard "Menu" button */}
      <SlideOutMenu
        isOpen={showMenu}
        onClose={() => setShowMenu(false)}
        title={props.name}
        items={menuItems}
        side="right"
        closeLabel={t('community.menu.close', 'Close menu')}
      />

      {alertElement}

      {/* Main content */}
      <main id="main" tabIndex={-1} className={styles.body}>
        <Suspense fallback={<div className={styles.loadingState}><p>{t('common.loading', 'Loading…')}</p></div>}>
          <ErrorBoundary fallbackMessage={sectionError}>
            <Routes>
              <Route path="activity" element={<Navigate to={`/community/${communityId}`} replace />} />
              <Route path="initiative" element={<Navigate to={`/community/${communityId}`} replace />} />
              <Route path="issues" element={<Navigate to={`/community/${communityId}`} replace />} />
              <Route path="collaborations" element={<Navigate to={`/community/${communityId}`} replace />} />
              <Route path="share" element={<Navigate to={`/community/${communityId}/members`} replace />} />
              <Route path="collab" element={<Section name="collab"><DemoOnlyPage><CollabList communityId={communityId!} /></DemoOnlyPage></Section>} />
              <Route
                path="collab/:collabId"
                element={
                  <Section name="collab">
                    <DemoOnlyPage>
                      <ErrorBoundary fallbackMessage={sectionError}>
                        <CollabPage communityId={communityId!} />
                      </ErrorBoundary>
                    </DemoOnlyPage>
                  </Section>
                }
              />
              <Route
                path="chat"
                element={
                  <Section name="chat">
                    <DemoOnlyPage>
                      <ErrorBoundary fallbackMessage={sectionError}>
                        <ChatTopicList communityId={communityId!} />
                      </ErrorBoundary>
                    </DemoOnlyPage>
                  </Section>
                }
              />
              <Route
                path="chat/:topicId"
                element={
                  <Section name="chat">
                    <DemoOnlyPage>
                      <ErrorBoundary fallbackMessage={sectionError}>
                        <ChatTopic />
                      </ErrorBoundary>
                    </DemoOnlyPage>
                  </Section>
                }
              />
              <Route path="members" element={<TwoStatePage><Members communityId={communityId!} onShareInvite={() => void handleShareJoinCredentials()} /></TwoStatePage>} />
              <Route path="currency" element={<Section name="currency"><DemoOnlyPage><Currency communityId={communityId!} /></DemoOnlyPage></Section>} />
              <Route path="identity" element={<RealOnlyPage><IdentityTrust communityId={communityId!} onShareInvite={() => void handleShareJoinCredentials()} /></RealOnlyPage>} />
              <Route path="settings" element={<Section name="settings"><DemoOnlyPage><CommunitySettings communityId={communityId!} /></DemoOnlyPage></Section>} />
              <Route path="create-initiative" element={<TwoStatePage><CreateInitiativePage /></TwoStatePage>} />
              <Route path="write-together" element={<Section name="write-together"><DemoOnlyPage><WriteTogetherPage communityId={communityId!} /></DemoOnlyPage></Section>} />
              <Route path="*" element={<TwoStatePage><CommunityHome communityId={communityId!} onOpenMenu={() => setShowMenu(true)} isDemo={isDemo} /></TwoStatePage>} />
            </Routes>
          </ErrorBoundary>
        </Suspense>
      </main>

    </div>
  );
};

export default CommunityView;
