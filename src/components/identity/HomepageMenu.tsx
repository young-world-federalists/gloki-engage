import React, { useState } from 'react';
import { useNavigate, useLocation, matchPath } from 'react-router-dom';
import {
  User, QrCode, Plus, LogOut, EyeOff, Info, Mail, LayoutGrid, Sparkles,
  PlusCircle, PenLine, Bell, Users2, MessageSquare, MessagesSquare, Coins, Users, Shield, Settings, FlaskConical, ShieldCheck, UserPlus,
} from 'lucide-react';
import { useAppSelector } from '../../store/hooks';
import { useT, useTn } from '../../i18n';
import { isBeta, isPilot } from '../../appMode';
import { DEMO_ONLY_SECTIONS, has, hasCommunitySection, hasPeople } from '../../features';
import { pushOffered } from '../../services/push/config';
import { isDemoDataMode } from '../../services/dataMode';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import { createRoundPath } from '../../services/pilot/paths';
import { MenuSettings, SlideOutMenu, type SlideOutMenuItem } from '../shared';
import { useVerificationRegistry } from '../../hooks/useVerificationRegistry';
import { useDoorKnocks } from '../../hooks/useDoorKnocks';
import { letInPath } from '../../utils/joinRequest';
import { mostWaiting } from '../../utils/waitingList';
import { useAlert } from '../shared/useAlert';
import ProvenanceLine from './ProvenanceLine';
import menuStyles from './HomepageMenu.module.scss';

const VerificationDemoStateDialog = import.meta.env.DEV
  ? React.lazy(() => import('./verification/VerificationDemoState.demo'))
  : null;

interface HomepageMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

/**
 * The global slide-out menu (Welcome guide, Profile, Communities, Join, Create,
 * Hidden, About, Contact, Logout). A thin item config over the shared
 * `SlideOutMenu` so it stays visually and behaviourally identical to the
 * per-community menu — see CommunityView.
 *
 * Context-aware (W6 6.4): this is the one menu trigger present on every page (the
 * AppHeader hamburger). When the user is inside a community, it prepends that
 * community's section-nav (mirroring CommunityView's menu, reusing the same
 * `community.menu.*` keys) so every mini-app is reachable from every section page
 * — the reachability guarantee that avoids a second header or a left drawer
 * (both deleted + locked; the desktop stage rail of 21 Dec 2026 is the stage
 * footer in another place, not a drawer). The community menu's stateful actions (Share / Invite /
 * Leave / demo reset) stay exclusive to the community menu opened from its home.
 */
const HomepageMenu: React.FC<HomepageMenuProps> = ({ isOpen, onClose, onNavigate, onLogout }) => {
  const t = useT();
  const tn = useTn();
  const navigate = useNavigate();
  const location = useLocation();
  const hiddenCount = useAppSelector((s) => s.preferences.hidden.length);
  // Requests waiting for the user's vouch, from the shared verification
  // snapshot (no extra read). Only verified people receive requests.
  const registry = useVerificationRegistry();
  const me = registry.me?.publicKey ?? '';
  const vouchRequests = me && registry.isVerified(me)
    ? (registry.status?.requests ?? []).filter((r) => r.approver === me && r.status === 'pending').length
    : 0;
  // What the "Get verified" row counts: those requests, and for the steward one more when somebody
  // has held the one verification place for more than a day (they can free it there).
  const verificationWaiting = vouchRequests + (registry.stewardShouldLook ? 1 : 0);
  // People this person invited who knocked and wait to be let in: each row opens the page that lets them in.
  const knocks = useDoorKnocks(me);
  // Messages and requests waiting: a count, never a name or a text.
  const unread = useUnreadMessages().total;
  const [demoOpen, setDemoOpen] = useState(false);
  const { showConfirm, alertElement } = useAlert();
  // A key-only account has no "forgot password": one mis-tap on Logout must not
  // end it silently. Asked in both builds since 21 Dec 2026 (was beta only).
  const logout = () => {
    void showConfirm(
      t('menu.logoutConfirmBody', 'You will need your passkey to sign in again. Gloki cannot recover it for you.'),
      { title: t('menu.logoutConfirmTitle', 'Log out?'), confirmLabel: t('menu.logout', 'Log out'), destructive: true },
    ).then((ok) => { if (ok) onLogout(); });
  };

  // The row that leads to the page the person is on is marked aria-current.
  const here = location.pathname;
  const at = (path: string) => here === path || here.startsWith(`${path}/`);

  // Each entry runs its action then closes the menu.
  const close = (fn: () => void) => () => {
    fn();
    onClose();
  };

  // Inside a community, surface its sections at the top of the global menu.
  const communityId = matchPath({ path: '/community/:communityId', end: false }, location.pathname)
    ?.params.communityId;

  // Pilot: a community is where members are let in and vouch; the sections
  // that are demo-only, and the issue pathway, are not offered.
  const communityNav: SlideOutMenuItem[] = communityId && isPilot
    ? [
        { key: 'c-create-round', icon: PlusCircle, label: t('pilot.home.start.go', 'Start a round'), onClick: close(() => navigate(createRoundPath(communityId))) },
        { key: 'c-members', icon: Users, label: t('community.menu.members', 'Members'), onClick: close(() => navigate(`/community/${communityId}/members`)), current: at(`/community/${communityId}/members`) },
        { key: 'c-identity', icon: Shield, label: t('community.menu.identity', 'Who is verified'), onClick: close(() => navigate(`/community/${communityId}/identity`)), current: at(`/community/${communityId}/identity`) },
      ]
    : communityId
    ? [
        { key: 'c-create-initiative', icon: PlusCircle, label: t('initiative.start', 'Start an issue'), onClick: close(() => navigate(`/community/${communityId}/create-initiative`)), current: at(`/community/${communityId}/create-initiative`) },
        { key: 'c-write-together', icon: PenLine, label: t('community.menu.writeTogether', 'Write together'), onClick: close(() => navigate(`/community/${communityId}/write-together`)), current: at(`/community/${communityId}/write-together`) },
        { key: 'c-collab', icon: Users2, label: t('community.menu.collab', 'Shared workspaces'), onClick: close(() => navigate(`/community/${communityId}/collab`)), current: at(`/community/${communityId}/collab`) },
        { key: 'c-chat', icon: MessageSquare, label: t('community.menu.chat', 'Chat'), onClick: close(() => navigate(`/community/${communityId}/chat`)), current: at(`/community/${communityId}/chat`) },
        { key: 'c-currency', icon: Coins, label: t('community.menu.funds', 'Community funds'), onClick: close(() => navigate(`/community/${communityId}/currency`)), current: at(`/community/${communityId}/currency`) },
        { key: 'c-members', icon: Users, label: t('community.menu.members', 'Members'), onClick: close(() => navigate(`/community/${communityId}/members`)), current: at(`/community/${communityId}/members`) },
        { key: 'c-identity', icon: Shield, label: t('community.menu.identity', 'Who is verified'), onClick: close(() => navigate(`/community/${communityId}/identity`)), current: at(`/community/${communityId}/identity`) },
        { key: 'c-settings', icon: Settings, label: t('community.menu.settings', 'Settings'), onClick: close(() => navigate(`/community/${communityId}/settings`)), current: at(`/community/${communityId}/settings`) },
      ].filter((item) => {
        // As in the community's own menu (CommunityView): no way to a page the page's data layer does not have.
        const section = item.key.replace(/^c-/, '');
        return hasCommunitySection(section) && (isDemoDataMode() ? section !== 'identity' : !DEMO_ONLY_SECTIONS.has(section));
      })
    : [];

  // The newest few, each to be let in alone. When more wait, a last row opens the list where several
  // can be let in at once, in the community where the most people wait.
  const KNOCK_ROWS = 5;
  const moreKnocks = knocks.length - KNOCK_ROWS;
  const knockRows: SlideOutMenuItem[] = knocks.slice(0, KNOCK_ROWS).map((k) => ({
    key: `knock-${k.community}-${k.agent}`,
    icon: UserPlus,
    label: k.name && k.communityName
      ? t('menu.knockNamed', '{name} asks to join {community}', { name: k.name, community: k.communityName })
      : k.communityName
        ? t('menu.knockUnnamed', 'Someone asks to join {community}', { community: k.communityName })
        : t('menu.knock', 'Someone asks to join your community'),
    onClick: close(() => navigate(letInPath(k.community, k.agent, k.name, true))),
  }));
  if (moreKnocks > 0) {
    knockRows.push({
      key: 'knock-more',
      icon: Users,
      label: tn('council.b.menu.more', moreKnocks, { one: '{n} more is waiting', other: '{n} more are waiting' }),
      onClick: close(() => navigate(`/community/${mostWaiting(knocks)}/members`)),
    });
  }

  // S42 — the beta menu: forum, verification, profile. Community entries are
  // hidden by the flag, not removed.
  const betaItems: SlideOutMenuItem[] = [
    { key: 'forum', icon: MessageSquare, label: t('beta.menu.forum', 'Forum'), onClick: close(() => navigate('/forum')), current: at('/forum') },
    { key: 'verification', icon: ShieldCheck, label: t('beta.menu.verification', 'Get verified'), onClick: close(() => onNavigate('verification')), badge: verificationWaiting, current: at('/identity/verification') },
  ];
  const communityItems: SlideOutMenuItem[] = [
    { key: 'communities', icon: LayoutGrid, label: t('menu.communities', 'Communities'), onClick: close(() => onNavigate('communities')), current: at('/identity/communities') },
    // Pilot: people join from an invite link, so the QR and paste page is not offered.
    ...(isPilot
      ? []
      : [{ key: 'join', icon: QrCode, label: t('menu.join', 'Join a community'), onClick: close(() => onNavigate('join')), current: at('/identity/join') } as SlideOutMenuItem]),
    { key: 'create', icon: Plus, label: t('menu.createCommunity', 'Create a community'), onClick: close(() => navigate('/create-community')), current: at('/create-community') },
  ];

  const globalItems: SlideOutMenuItem[] = [
    // Divide the community group from the global group (only when both are shown).
    // Pilot: the round is home; the welcome guide is one profile step, reached from Profile.
    isPilot
      ? { key: 'round', icon: Sparkles, label: t('pilot.shared.menu.round', 'Your round'), onClick: close(() => navigate('/')), dividerBefore: communityNav.length > 0 || knockRows.length > 0, current: at('/') }
      : { key: 'welcome', icon: Sparkles, label: t('onboarding.menuEntry', 'Welcome guide'), onClick: close(() => navigate('/welcome')), dividerBefore: communityNav.length > 0 || knockRows.length > 0, current: at('/welcome') },
    ...(isBeta ? betaItems : []),
    ...(hasPeople('messages') && !isDemoDataMode()
      ? [{ key: 'messages', icon: MessagesSquare, label: t('people.menu.messages', 'Messages'), onClick: close(() => onNavigate('messages')), badge: unread, current: at('/identity/messages') } as SlideOutMenuItem]
      : []),
    ...(isPilot && !communityId ? [{ key: 'start-round', icon: PlusCircle, label: t('pilot.home.start.go', 'Start a round'), onClick: close(() => navigate('/rounds?start=1')) } as SlideOutMenuItem] : []),
    { key: 'profile', icon: User, label: t('menu.profile', 'Profile'), onClick: close(() => onNavigate('profile')), current: at('/identity/profile') },
    // Only in a build with a notification server: the page is where the switch is.
    ...(pushOffered()
      ? [{ key: 'notifications', icon: Bell, label: t('notifications.title', 'Notifications'), onClick: close(() => onNavigate('notifications')), current: at('/identity/notifications') } as SlideOutMenuItem]
      : []),
    // The hub serves everyone: getting verified, and, once verified,
    // answering requests to vouch (the badge) and the steward's tools.
    ...(isBeta
      ? []
      : [{ key: 'verification', icon: ShieldCheck, label: t('menu.verification', 'Get verified'), onClick: close(() => onNavigate('verification')), badge: verificationWaiting, current: at('/identity/verification') } as SlideOutMenuItem]),
    ...(isBeta ? [] : communityItems),
    // The shared forum, after the communities (staging and main; the beta lists it above).
    ...(!isBeta && !isPilot && has('forum')
      ? [{ key: 'forum', icon: MessageSquare, label: t('beta.menu.forum', 'Forum'), onClick: close(() => navigate('/forum')), current: at('/forum') } as SlideOutMenuItem]
      : []),
    ...(isBeta || isPilot
      ? []
      : [{ key: 'hidden', icon: EyeOff, label: t('menu.hidden', 'Hidden communities'), onClick: close(() => onNavigate('hidden')), badge: hiddenCount, dividerBefore: true, current: at('/identity/hidden') } as SlideOutMenuItem]),
    // Pilot: the About text describes the whole pathway, which this build does not have.
    ...(isPilot ? [] : [{ key: 'about', icon: Info, label: t('menu.about', 'About'), onClick: close(() => onNavigate('about')), dividerBefore: isBeta, current: at('/identity/about') } as SlideOutMenuItem]),
    { key: 'contact', icon: Mail, label: t('menu.contact', 'Contact'), onClick: close(() => onNavigate('contact')), current: at('/identity/contact') },
    ...(import.meta.env.DEV
      ? [{ key: 'demo-verification', icon: FlaskConical, label: t('demo.verification.menu', 'Demo: verification state'), onClick: close(() => setDemoOpen(true)), dividerBefore: true } as SlideOutMenuItem]
      : []),
    // Last, under a rule, in ink (not red): leaving is a choice, not an alarm.
    // The confirm that follows carries the warning.
    { key: 'logout', icon: LogOut, label: t('menu.logout', 'Log out'), onClick: close(logout), dividerBefore: true },
  ];

  // Knocks first: someone is waiting.
  const items: SlideOutMenuItem[] = [
    ...knockRows,
    ...(knockRows.length ? communityNav.map((item, i) => (i === 0 ? { ...item, dividerBefore: true } : item)) : communityNav),
    ...globalItems,
  ];

  return (
    <>
      <SlideOutMenu
        isOpen={isOpen}
        onClose={onClose}
        title={t('menu.title', 'Menu')}
        items={items}
        side="right"
        closeLabel={t('menu.close', 'Close menu')}
        footer={
          <>
            <MenuSettings />
            <ProvenanceLine compact className={menuStyles.provenance} />
          </>
        }
      />
      {VerificationDemoStateDialog && (
        <React.Suspense fallback={null}>
          <VerificationDemoStateDialog isOpen={demoOpen} onClose={() => setDemoOpen(false)} />
        </React.Suspense>
      )}
      {alertElement}
    </>
  );
};

export default HomepageMenu;
