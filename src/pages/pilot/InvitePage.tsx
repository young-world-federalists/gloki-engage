import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { CircleAlert } from 'lucide-react';
import { Button, EmptyState } from '../../components/shared';
import PublicFrame from '../../components/pilot/shared/PublicFrame';
import NotBuilt from '../../components/pilot/shared/NotBuilt';
import { useT } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { invite as invites } from '../../services/pilot';

const LoginPage = lazy(() => import('../LoginPage'));

/**
 * The invite page, `/invite?i=…` (docs/PILOT.md, "What a participant does", 1).
 * Owner: W4, who replaces the two placeholders below and keeps the plumbing:
 *
 * - Signed out (`signedIn` false; mounted before the sign-in gate, so there is
 *   no session, no store data and no menu): show who invites, what is decided
 *   and the dates, all from the link and marked as the inviter's word. The
 *   invite is remembered on the device, "Continue" shows the sign-in page in
 *   place, and the URL stays, so after sign-in the app opens this page again.
 * - Signed in without a profile: to `/welcome` (one "You" step in the pilot
 *   build), which comes back here because the invite is remembered.
 * - Signed in with a profile: the join step (ask to be let in, wait, join,
 *   then the round's home; `forgetInvite()` once joined or turned down).
 */
const InvitePage: React.FC<{ signedIn: boolean }> = ({ signedIn }) => {
  const t = useT();
  const [params] = useSearchParams();
  const code = params.get(invites.INVITE_PARAM);
  const invite = invites.parseInvite(code);
  const [showSignIn, setShowSignIn] = useState(false);
  const { digitalAgentProfile, digitalAgentProfileChecked } = useAppSelector((s) => s.user);

  useEffect(() => {
    if (code && invite) invites.rememberInvite(code);
  }, [code, invite]);

  if (!invite) {
    return (
      <PublicFrame>
        <EmptyState
          icon={<CircleAlert size={48} aria-hidden />}
          title={t('pilot.shared.inviteBroken.title', 'This invite link is not complete')}
          message={t('pilot.shared.inviteBroken.body', 'Ask the person who invited you to send the link again.')}
        />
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
        <NotBuilt screen={`Invite to ${invite.roundTitle || invite.communityName}`} owner="W4" />
        <Button fullWidth size="lg" onClick={() => setShowSignIn(true)}>
          {t('pilot.shared.inviteContinue', 'Continue')}
        </Button>
      </PublicFrame>
    );
  }

  // Signed in: a person needs a name and a country before they ask to be let in.
  if (digitalAgentProfileChecked && !digitalAgentProfile) return <Navigate to="/welcome" replace />;

  return (
    <PublicFrame>
      <NotBuilt screen={`Join ${invite.roundTitle || invite.communityName}`} owner="W4" />
    </PublicFrame>
  );
};

export default InvitePage;
