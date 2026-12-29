import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import PublicFrame from '../../components/pilot/shared/PublicFrame';
import BrokenInvite from '../../components/pilot/join/BrokenInvite';
import InviteWelcome from '../../components/pilot/join/InviteWelcome';
import JoinRound from '../../components/pilot/join/JoinRound';
import { noteTapped, wasTapped } from '../../components/pilot/join/tapped';
import { useT } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { invite as invites, rules, type Invite } from '../../services/pilot';

const LoginPage = lazy(() => import('../LoginPage'));

/**
 * The invite page, `/invite?i=…` (docs/PILOT.md, "What a participant does", 1).
 *
 * Everyone sees the invite's welcome before anything else, signed in or not:
 * joining makes the person's node a partner of the community and gives it
 * their name, so it takes their tap on "Join the round" and never a link alone.
 * The tap is kept for this tab (join/tapped.ts) and carries on by itself:
 *
 * - Signed out (`signedIn` false; mounted before the sign-in gate, so there is
 *   no session, no store data and no menu): the sign-in page in place, with
 *   the URL kept, so after sign-in the app opens this page again.
 * - Signed in without a profile: to `/welcome` (one "You" step in the pilot
 *   build), which comes back here because the invite is remembered.
 * - Signed in with a profile: joining (JoinRound), then the round's home.
 *
 * A link for one person carries a key after its `#` (services/pilot/invite.ts).
 * It is kept with the invite until the person is in, and goes nowhere else.
 */
const InvitePage: React.FC<{ signedIn: boolean }> = ({ signedIn }) => {
  const code = useSearchParams()[0].get(invites.INVITE_PARAM);
  const invite = invites.parseInvite(code);
  if (!code || !invite) {
    return (
      <PublicFrame>
        <BrokenInvite />
      </PublicFrame>
    );
  }
  return <Visit key={code} code={code} invite={invite} signedIn={signedIn} />;
};

const Visit: React.FC<{ code: string; invite: Invite; signedIn: boolean }> = ({ code, invite, signedIn }) => {
  const t = useT();
  const { hash } = useLocation();
  const key = invites.inviteKeyIn(hash) || invites.pendingInviteKey(code);
  const [tapped, setTapped] = useState(() => wasTapped(code));
  const [showSignIn, setShowSignIn] = useState(false);
  const { digitalAgentProfile, digitalAgentProfileChecked, contracts } = useAppSelector((s) => s.user);
  // Joining refreshes the store, and a refresh that fails empties the profile.
  // Once joining has begun, that must not send the person away.
  const [joining, setJoining] = useState(false);
  if (signedIn && tapped && digitalAgentProfile && !joining) setJoining(true);

  useEffect(() => { invites.rememberInvite(code, invites.inviteKeyIn(hash)); }, [code, hash]);

  const go = () => {
    noteTapped(code);
    setTapped(true);
    setShowSignIn(true);
  };

  if (!signedIn && showSignIn) {
    return (
      <Suspense fallback={null}>
        <LoginPage onBack={() => setShowSignIn(false)} />
      </Suspense>
    );
  }
  if (!signedIn || !tapped) {
    // To copy: this address, and the key also when the address has lost it (coming back from "See the invite").
    const here = window.location.href.split('#')[0];
    const member = signedIn && contracts.some((c) => rules.sameAgent(c.id, invite.community));
    return (
      <PublicFrame>
        <InviteWelcome invite={invite} link={key ? invites.withInviteKey(here, key) : here} personal={key !== ''} member={member} onContinue={go} />
      </PublicFrame>
    );
  }

  // A person needs a name and a country before they ask to be let in.
  if (!joining && digitalAgentProfileChecked && !digitalAgentProfile) return <Navigate to="/welcome" replace />;

  return (
    <PublicFrame>
      {joining ? (
        <JoinRound invite={invite} inviteKey={key} />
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
