import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import PublicFrame from '../../components/pilot/shared/PublicFrame';
import BrokenInvite from '../../components/pilot/join/BrokenInvite';
import InviteWelcome from '../../components/pilot/join/InviteWelcome';
import JoinRound from '../../components/pilot/join/JoinRound';
import { useT } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { invite as invites } from '../../services/pilot';

const LoginPage = lazy(() => import('../LoginPage'));

/**
 * The invite page, `/invite?i=…` (docs/PILOT.md, "What a participant does", 1).
 *
 * - Signed out (`signedIn` false; mounted before the sign-in gate, so there is
 *   no session, no store data and no menu): who invites, what is decided and
 *   the dates, all from the link. The invite is remembered on the device, the
 *   button shows the sign-in page in place, and the URL stays, so after
 *   sign-in the app opens this page again.
 * - Signed in without a profile: to `/welcome` (one "You" step in the pilot
 *   build), which comes back here because the invite is remembered.
 * - Signed in with a profile: straight to joining (JoinRound), then the
 *   round's home.
 */
const InvitePage: React.FC<{ signedIn: boolean }> = ({ signedIn }) => {
  const t = useT();
  const [params] = useSearchParams();
  const code = params.get(invites.INVITE_PARAM);
  const invite = invites.parseInvite(code);
  const [showSignIn, setShowSignIn] = useState(false);
  const { digitalAgentProfile, digitalAgentProfileChecked } = useAppSelector((s) => s.user);
  // Joining refreshes the store, and a refresh that fails empties the profile.
  // Once joining has begun, that must not send the person away.
  const [joining, setJoining] = useState(false);
  if (signedIn && digitalAgentProfile && !joining) setJoining(true);

  const valid = invite !== null;
  useEffect(() => {
    if (code && valid) invites.rememberInvite(code);
  }, [code, valid]);

  if (!invite) {
    return (
      <PublicFrame>
        <BrokenInvite />
      </PublicFrame>
    );
  }

  if (!signedIn) {
    if (showSignIn) {
      return (
        <Suspense fallback={null}>
          <LoginPage />
        </Suspense>
      );
    }
    return (
      <PublicFrame>
        <InviteWelcome invite={invite} onContinue={() => setShowSignIn(true)} />
      </PublicFrame>
    );
  }

  // Signed in: a person needs a name and a country before they ask to be let in.
  if (!joining && digitalAgentProfileChecked && !digitalAgentProfile) return <Navigate to="/welcome" replace />;

  return (
    <PublicFrame>
      {joining ? (
        <JoinRound key={code} invite={invite} />
      ) : (
        <div className="loading-container" role="status">
          <div className="loading-spinner"></div>
          <p>{t('pilot.join.profile', 'Looking for your profile…')}</p>
        </div>
      )}
    </PublicFrame>
  );
};

export default InvitePage;
