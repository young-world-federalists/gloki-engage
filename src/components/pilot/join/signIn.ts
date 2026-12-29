import type { TFunction } from '../../../i18n';
// The sign-in page is in every build, so it takes this one small module of the pilot and not the whole facade.
import { INVITE_PARAM, parseInvite, pendingInvite } from '../../../services/pilot/invite';
import { fromIcon } from './fromIcon';

/** Whether the address is a round's invitation (`/invite?i=…`), whose own page came before the sign-in page and showed the home screen steps. */
export function openedRoundInvite(pathname: string, search: string): boolean {
  return /\/invite\/?$/.test(pathname) && parseInvite(new URLSearchParams(search).get(INVITE_PARAM)) !== null;
}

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
    // "Server" everywhere in the pilot, where the full app says "node".
    otherNode: t('pilot.join.signin.otherNode', 'Use a different server'),
    nodeLabel: t('pilot.join.signin.server', 'Your server'),
    nodeDefault: t('pilot.join.signin.serverDefault', 'The Gloki team runs this server.'),
    nodeAddress: t('pilot.join.signin.serverAddress', 'Address of your server'),
    nodeAddressInvalid: t('pilot.join.signin.serverInvalid', 'Enter a full address, like https://your-server.org.'),
    nodeReads: t('pilot.join.signin.serverReads', 'Whoever runs your server can read what you store on it. It is not encrypted yet.'),
    closedBody: t('pilot.join.signin.closed', 'You are not signed in. You can try again. If the window showed an error, check the date and time on this device. If they are right, the server may be down: try again in a few minutes.'),
    unreachableTitle: t('pilot.join.signin.unreachable', 'We cannot reach the server'),
    refusedTitle: t('pilot.join.signin.refused', 'The server did not sign you in'),
    refusedBody: t('pilot.join.signin.refusedBody', 'Try again. If you chose a different server, check its address.'),
    waitingPhone: t('pilot.join.signin.waitingPhone', 'Approve on your server’s page with your passkey. It closes by itself and brings you back here. It can take up to half a minute before you can approve.'),
    go: t('pilot.join.signin.go', 'Continue'),
    node: invite?.server,
    /** A round's address opened signed out on an iPhone, as a reminder's link is: the person's account may be in the icon. */
    fromIcon: window.location.pathname.startsWith(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/round/`) ? fromIcon(t) : null,
    /** An invite is waiting: the page needs no note for people who came without one. */
    invited: !!invite,
  };
}
