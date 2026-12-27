import React, { Suspense } from 'react';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Communities from '../components/identity/Communities';
import Profile from '../components/identity/Profile';
import JoinCommunity from '../components/identity/JoinCommunity';
import AboutPage from '../components/identity/AboutPage';
import ContactPage from '../components/identity/ContactPage';
import KeepsPage from '../components/identity/KeepsPage';
import PublicPageSettings from '../components/identity/PublicPageSettings';
import PersonPage from '../components/identity/PersonPage';
import { RealOnlyPage, DemoOnlyPage, TwoStatePage, LoadingState } from '../components/shared';
import VerificationHub from '../components/identity/verification/VerificationHub';
import RequestPage from '../components/identity/verification/RequestPage';
import ApprovePage from '../components/identity/verification/ApprovePage';
import InvitePage from '../components/identity/verification/InvitePage';
import CallFlow from '../components/identity/verification/CallFlow';
import DailySession from '../components/identity/verification/DailySession';
import NotificationCenter from '../components/identity/notifications/NotificationCenter';
import { useT } from '../i18n';
import { isBeta } from '../appMode';
import { pushOffered } from '../services/push/config';
import { hasPeople } from '../features';
import styles from './Container.module.scss';

const PushSettings = React.lazy(() => import('../components/push/PushSettings'));
// Loaded when opened: the message screens bring the encryption with them.
const MessagesPage = React.lazy(() => import('../components/messages/MessagesPage'));
const ConversationPage = React.lazy(() => import('../components/messages/ConversationPage'));
const MessagesSettings = React.lazy(() => import('../components/messages/MessagesSettings'));

const IdentityView: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const t = useT();

  // D3 page-title standard: the sub-route's title renders in the AppHeader's
  // title block (the page's single <h1>), not as an in-content heading. The
  // title stands alone: no "Account" or "Verification" label above it
  // (22 Dec 2026, no eyebrows above headings). The i18n keys `identity.eyebrow`
  // and `verification.eyebrow` stay in the dictionaries, now unused.
  const titles: Record<string, { title: string }> = {
    communities: { title: t('communities.title', 'Your communities') },
    hidden: { title: t('communities.hiddenTitle', 'Hidden communities') },
    profile: { title: t('profile.title', 'Profile') },
    join: { title: t('join.title', 'Join a community') },
    about: { title: t('about.title', 'About Gloki') },
    keeps: { title: t('council.c.keeps.title', 'What Gloki keeps') },
    contact: { title: t('contact.title', 'Contact Gloki') },
    verification: { title: t('verification.title', 'Get verified') },
    notifications: { title: t('notifications.title', 'Notifications') },
    person: { title: t('people.person.title', 'Public page') },
    messages: { title: t('people.menu.messages', 'Messages') },
  };
  // S36 — verification sub-pages (D9: nested here, no new top-level route).
  const verificationTitles: Record<string, { title: string }> = {
    request: { title: t('verification.request.title', 'Ask someone to vouch for you') },
    approve: { title: t('verification.approve.title', 'People asking you to vouch') },
    invite: { title: t('verification.invite.title', 'Invitations') },
    call: { title: t('verification.call.title', 'Verification call') },
    daily: { title: t('verification.daily.title', 'Daily verification') },
  };
  const [, , sub = 'communities', leaf] = pathname.split('/');
  const isVerification = sub === 'verification';
  // Where the header's back arrow goes: a verification sub page to the hub,
  // hidden communities to the list; anything else one step back, or home when
  // the page was opened from a link and there is no step to go back to.
  const back = () => {
    if (isVerification && leaf) navigate('/identity/verification');
    else if (sub === 'hidden') navigate('/identity/communities');
    else if (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0) navigate(-1);
    else navigate('/');
  };
  const peopleTitle = sub === 'profile' && leaf === 'public' ? { title: t('people.profile.title', 'Your public page') }
    : sub !== 'messages' || !leaf ? null
    : leaf === 'settings' ? { title: t('people.menu.messageSettings', 'Message settings') }
    : { title: t('people.menu.conversation', 'Conversation') };
  const head = (isVerification && leaf && verificationTitles[leaf]) || peopleTitle || titles[sub] || titles.communities;

  return (
    <div className={styles.container}>
      <AppHeader
        title={head.title}
        // One back control on every sub page, in the header. The list of
        // communities is the full app's account home and has none.
        showBack={sub !== 'communities'}
        onBack={back}
      />

      <main id="main" tabIndex={-1} className={styles.content}>
        <div className={styles.main}>
          <Routes>
            {/* S42 — the beta has no communities: those pages go back to `/`
                and the account's index is the profile. */}
            <Route index element={<Navigate to={isBeta ? '/identity/profile' : '/identity/communities'} replace />} />
            <Route path="communities" element={isBeta ? <Navigate to="/" replace /> : <Communities />} />
            <Route path="profile" element={<RealOnlyPage><Profile /></RealOnlyPage>} />
            {/* Public pages and messages: no route at all where the build lacks them. */}
            {hasPeople('profiles') && (
              <>
                <Route path="profile/public" element={<RealOnlyPage><PublicPageSettings /></RealOnlyPage>} />
                <Route path="person/:agent" element={<RealOnlyPage><PersonPage /></RealOnlyPage>} />
              </>
            )}
            {hasPeople('messages') && (
              <>
                <Route path="messages" element={<RealOnlyPage><Suspense fallback={<LoadingState />}><MessagesPage /></Suspense></RealOnlyPage>} />
                <Route path="messages/settings" element={<RealOnlyPage><Suspense fallback={<LoadingState />}><MessagesSettings /></Suspense></RealOnlyPage>} />
                <Route path="messages/:agent" element={<RealOnlyPage><Suspense fallback={<LoadingState />}><ConversationPage /></Suspense></RealOnlyPage>} />
              </>
            )}
            <Route path="join" element={isBeta ? <Navigate to="/" replace /> : <RealOnlyPage><JoinCommunity /></RealOnlyPage>} />
            <Route path="about" element={<AboutPage />} />
            <Route path="keeps" element={<KeepsPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="verification" element={<RealOnlyPage><VerificationHub /></RealOnlyPage>} />
            <Route path="verification/request" element={<RealOnlyPage><RequestPage /></RealOnlyPage>} />
            <Route path="verification/approve" element={<RealOnlyPage><ApprovePage /></RealOnlyPage>} />
            <Route path="verification/invite" element={<DemoOnlyPage><InvitePage /></DemoOnlyPage>} />
            <Route path="verification/call" element={<DemoOnlyPage><CallFlow /></DemoOnlyPage>} />
            <Route path="verification/daily" element={<DemoOnlyPage><DailySession /></DemoOnlyPage>} />
            {/* With a notification server in the build, the real page is its switch; without one, as before. */}
            <Route
              path="notifications"
              element={pushOffered()
                ? <TwoStatePage real={<React.Suspense fallback={null}><PushSettings /></React.Suspense>} demo={<NotificationCenter />} />
                : <DemoOnlyPage><NotificationCenter /></DemoOnlyPage>}
            />
            <Route path="hidden" element={isBeta ? <Navigate to="/" replace /> : <Communities showHidden />} />
            <Route path="*" element={<Navigate to={isBeta ? '/identity/profile' : '/identity/communities'} replace />} />
          </Routes>
        </div>
      </main>
    </div>
  );
};

export default IdentityView;
