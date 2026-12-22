import type { TFunction } from '../../../i18n';
// The sign-in page is in every build, so it takes this one small module of the pilot and not the whole facade.
import { parseInvite, pendingInvite } from '../../../services/pilot/invite';

/** The pilot build's words on the sign-in page (src/pages/LoginPage.tsx), and the node of the invite that brought the person here. */
export function pilotSignIn(t: TFunction) {
  const invite = parseInvite(pendingInvite());
  return {
    title: !invite
      ? t('pilot.join.signin.title', 'Sign in')
      : invite.roundTitle
        ? t('pilot.join.signin.join', 'Join “{title}”', { title: invite.roundTitle })
        : t('pilot.join.go', 'Join the round'),
    lead: t('pilot.join.signin.lead', 'No password. Your phone will ask for your fingerprint, face or screen lock a few times: to make your account, and to let this app act for you in the round.'),
    otherNode: t('pilot.join.signin.otherNode', 'Use a different node'),
    go: t('pilot.join.signin.go', 'Continue'),
    node: invite?.server,
  };
}
