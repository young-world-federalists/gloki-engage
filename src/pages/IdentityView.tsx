import React from 'react';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import Communities from '../components/identity/Communities';
import Profile from '../components/identity/Profile';
import JoinCommunity from '../components/identity/JoinCommunity';
import AboutPage from '../components/identity/AboutPage';
import ContactPage from '../components/identity/ContactPage';
import { RealOnlyPage, DemoOnlyPage } from '../components/shared';
import VerificationHub from '../components/identity/verification/VerificationHub';
import RequestPage from '../components/identity/verification/RequestPage';
import ApprovePage from '../components/identity/verification/ApprovePage';
import InvitePage from '../components/identity/verification/InvitePage';
import CallFlow from '../components/identity/verification/CallFlow';
import DailySession from '../components/identity/verification/DailySession';
import NotificationCenter from '../components/identity/notifications/NotificationCenter';
import { useT } from '../i18n';
import { isBeta } from '../appMode';
import styles from './Container.module.scss';

const IdentityView: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const t = useT();

  // D3 page-title standard: the sub-route's title renders in the AppHeader's
  // title block (the page's single <h1>), not as an in-content heading.
  const accountEyebrow = t('identity.eyebrow', 'Account');
  const verificationEyebrow = t('verification.eyebrow', 'Verification');
  const titles: Record<string, { title: string; eyebrow?: string }> = {
    communities: { title: t('communities.title', 'Your communities'), eyebrow: accountEyebrow },
    hidden: { title: t('communities.hiddenTitle', 'Hidden communities'), eyebrow: accountEyebrow },
    profile: { title: t('profile.title', 'Profile'), eyebrow: accountEyebrow },
    join: { title: t('join.title', 'Join a community'), eyebrow: accountEyebrow },
    about: { title: t('about.title', 'About Gloki') },
    contact: { title: t('contact.title', 'Contact Gloki') },
    // S43 (critique): "Verification" over "Get verified" says it twice; beta drops the eyebrow.
    verification: { title: t('verification.title', 'Get verified'), eyebrow: isBeta ? undefined : verificationEyebrow },
    notifications: { title: t('notifications.title', 'Notifications'), eyebrow: accountEyebrow },
  };
  // S36 — verification sub-pages (D9: nested here, no new top-level route).
  const verificationTitles: Record<string, { title: string; eyebrow?: string }> = {
    request: { title: t('verification.request.title', 'Ask someone to vouch for you'), eyebrow: verificationEyebrow },
    approve: { title: t('verification.approve.title', 'People asking you to vouch'), eyebrow: verificationEyebrow },
    invite: { title: t('verification.invite.title', 'Invitations'), eyebrow: verificationEyebrow },
    call: { title: t('verification.call.title', 'Verification call'), eyebrow: verificationEyebrow },
    daily: { title: t('verification.daily.title', 'Daily verification'), eyebrow: verificationEyebrow },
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
  const head = (isVerification && leaf && verificationTitles[leaf]) || titles[sub] || titles.communities;

  return (
    <div className={styles.container}>
      <AppHeader
        title={head.title}
        eyebrow={head.eyebrow}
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
            <Route path="join" element={isBeta ? <Navigate to="/" replace /> : <RealOnlyPage><JoinCommunity /></RealOnlyPage>} />
            <Route path="about" element={<AboutPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="verification" element={<RealOnlyPage><VerificationHub /></RealOnlyPage>} />
            <Route path="verification/request" element={<RealOnlyPage><RequestPage /></RealOnlyPage>} />
            <Route path="verification/approve" element={<RealOnlyPage><ApprovePage /></RealOnlyPage>} />
            <Route path="verification/invite" element={<DemoOnlyPage><InvitePage /></DemoOnlyPage>} />
            <Route path="verification/call" element={<DemoOnlyPage><CallFlow /></DemoOnlyPage>} />
            <Route path="verification/daily" element={<DemoOnlyPage><DailySession /></DemoOnlyPage>} />
            <Route path="notifications" element={<DemoOnlyPage><NotificationCenter /></DemoOnlyPage>} />
            <Route path="hidden" element={isBeta ? <Navigate to="/" replace /> : <Communities showHidden />} />
            <Route path="*" element={<Navigate to={isBeta ? '/identity/profile' : '/identity/communities'} replace />} />
          </Routes>
        </div>
      </main>
    </div>
  );
};

export default IdentityView;
