import React, { Suspense, lazy, useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { Server, ArrowLeft, ArrowRight, Building2, AlertCircle, X } from 'lucide-react';
import { useT } from '../i18n';
import { Button, InfoDisclosure, StageStrip } from '../components/shared';
import OrganizationSignIn, { type OrganizationSignInInput } from '../components/organization/OrganizationSignIn';
import { saveOrganization, clearOrganization } from '../services/organizationActor';
import { notifyOrganizationChanged } from '../hooks/useOrganization';
import { isBeta, isPilot } from '../appMode';
import { has } from '../features';
import { getBetaDoor } from '../components/onboarding/betaDoor';
import { accountKindLabel } from '../components/onboarding/accountKinds';
import ProvenanceLine from '../components/identity/ProvenanceLine';
import SignedOutTop from '../components/identity/SignedOutTop';
import { endSession, openNode } from '../services/ibc';
import { isSlowLine, isUnreachable, isWrongTime } from '../services/errorText';
import { KEY_FORGOTTEN_KEY, readStoredUser } from '../services/storedUser';
import { openedRoundInvite, pilotSignIn } from '../components/pilot/join/signIn';
import InviteOnlyNote from '../components/pilot/join/InviteOnlyNote';
import { APPLICATION_SERVER_URL } from '../services/applicationServer';
import { CONTACT_EMAIL } from '../components/identity/projectLinks';
import { INVITE_PARAM, inviteLink, parseInvite } from '../utils/inviteMessage';
import { currentPlace, onPhone, passkeyKeeper, signedInHereBefore, staysInBrowser } from '../utils/homeScreen';
import { openedLinkKind } from '../utils/openedLink';
import { orNothing } from '../services/appUpdate';
import { cleanNodeAddress, readNodeHistory } from '../utils/nodeAddress';
import { nodeReads } from '../utils/nodeReads';
import styles from './LoginPage.module.scss';

// Loaded after the page: it reads the pilot's facade, which the sign-in page must not wait for.
const InAppHint = lazy(() => import('../components/identity/InAppHint').catch(orNothing));
// Gloki on the home screen (26 Dec 2026): on an iPhone before an account exists here, and the
// paste field in the icon. And whether this phone can make a passkey.
const HomeScreenFirst = lazy(() => import('../components/identity/HomeScreenFirst').catch(orNothing));
const PasteLink = lazy(() => import('../components/identity/PasteLink').catch(orNothing));
const PasskeyCheck = lazy(() => import('../components/identity/PasskeyCheck').catch(orNothing));

/** The invitation in the address as a link to send on, its key included; null when there is none. */
function invitationToCopy(): string | null {
  try {
    const invite = parseInvite(new URLSearchParams(window.location.search).get(INVITE_PARAM), window.location.hash);
    return invite ? inviteLink(invite) : null;
  } catch {
    return null;
  }
}

// An invitation link opened while signed out: the page says where signing in leads.
// In the beta the sign-in page renders outside the router, so the address is read directly.
function openedInvite() {
  try {
    return parseInvite(new URLSearchParams(window.location.search).get(INVITE_PARAM));
  } catch {
    return null;
  }
}

// The node the login suggests: the application account's own node.
const DEFAULT_SERVER_URL = APPLICATION_SERVER_URL;

/** The host of a node address as people read it ("ouri.gloki.contact"); the text as typed when it is not an address yet. */
function hostOf(url: string): string {
  const node = cleanNodeAddress(url);
  return node ? new URL(node).host : url;
}

/** True when `url` is the node this build suggests. Only for that node does the page say who runs it. */
function isDefaultNode(url: string): boolean {
  return cleanNodeAddress(url) === cleanNodeAddress(DEFAULT_SERVER_URL);
}

/** Why a sign-in did not work, in the few kinds the page can explain. */
type SignInProblemKind = 'closed' | 'blocked' | 'unreachable' | 'slowLine' | 'refused' | 'declined' | 'clock' | 'again' | 'generic';
interface SignInProblem {
  kind: SignInProblemKind;
  /** The raw message, shown only under "Technical details". */
  detail?: string;
}

/**
 * Sorts a failed sign-in into a kind the page has plain words for. The node
 * client and services/ibc.ts report in English sentences, so this matches on
 * them; anything unknown is 'generic' and keeps its text for the details.
 */
function signInProblem(error: unknown): SignInProblem {
  const detail = error instanceof Error ? error.message : String(error ?? '');
  const text = detail.toLowerCase();
  if (text.includes('approval window was closed')) return { kind: 'closed' };
  if (text.includes('approval window was blocked') || text.includes('blocked the approval window')) return { kind: 'blocked' };
  if (text.includes('did not approve') || text.includes('user denied')) return { kind: 'declined' };
  if (text.includes('did not sign you in')) return { kind: 'refused' };
  if (isWrongTime(error)) return { kind: 'clock', detail };
  if (isSlowLine(error)) return { kind: 'slowLine', detail };
  if (isUnreachable(error)) {
    return { kind: 'unreachable', detail };
  }
  return { kind: 'generic', detail };
}

/** What this browser keeps under `key`; null also when its storage is blocked. */
function storedText(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The reason a session ended on its own (AuthContext leaves it in localStorage), read once. */
function storedProblem(): SignInProblem | null {
  const stored = storedText('loginError');
  if (stored === null) return null;
  const problem = signInProblem(stored);
  // A stored session that could not resume: the person only has to sign in again.
  // A first sign-in that failed after the node answered keeps the general words.
  const fromLogin = storedText('loginErrorFrom') === 'login';
  return problem.kind === 'generic' && !fromLogin ? { kind: 'again' } : problem;
}

interface LoginPageProps {
  /** S42 — beta only: the doors page renders this as its sign-in screen and owns "Back". */
  onBack?: () => void;
  /** true when the person came here by choosing a door: focus moves to the heading, so a screen reader says where they are. */
  focusHeading?: boolean;
}

const LoginPage: React.FC<LoginPageProps> = ({ onBack, focusHeading }) => {
  const { login, isSigningIn } = useAuth();
  const t = useT();
  // Pilot only: the words of this page, and the node the waiting invite names.
  const pilot = isPilot ? pilotSignIn(t) : null;
  const [invite] = useState(openedInvite);
  // The full app opens a round's invitation too (staging): its page has shown the icon and the copy step already.
  const [roundInvite] = useState(() => openedRoundInvite(window.location.pathname, window.location.search));
  // Where this page runs, for the home screen and passkey words (utils/homeScreen.ts).
  const [place] = useState(currentPlace);
  const phone = onPhone(place, navigator.userAgent);
  const keeper = passkeyKeeper(place, navigator.userAgent);
  // On an iPhone, the icon first: only while this browser has had no account, and until the person chooses to stay.
  const [homeFirst, setHomeFirst] = useState(() => place.kind === 'iphone' && !roundInvite && !staysInBrowser() && !signedInHereBefore());
  // The node's window keeps the last person's account after they sign out of Gloki (ibc-go approve.mjs),
  // and only the node's own page can sign them out there.
  const [usedBefore] = useState(signedInHereBefore);
  // In the icon, signed out, nothing opened yet: the invitation comes in by paste.
  const pasteHere = place.kind === 'installed' && invite === null && !roundInvite && !(pilot?.invited ?? false);
  const [serverUrl, setServerUrl] = useState(() =>
    // A kept address that is no address (a damaged entry) would leave both buttons dead.
    pilot?.node ?? cleanNodeAddress(readStoredUser()?.serverUrl ?? '') ?? DEFAULT_SERVER_URL);
  const [serverUrlHistory, setServerUrlHistory] = useState<string[]>(() => {
    const historyArray = readNodeHistory(storedText('serverUrlHistory'));

    return historyArray.includes(DEFAULT_SERVER_URL)
      ? [DEFAULT_SERVER_URL, ...historyArray.filter(url => url !== DEFAULT_SERVER_URL)]
      : [DEFAULT_SERVER_URL, ...historyArray];
  });
  const [showHistory, setShowHistory] = useState(false);
  const [problem, setProblem] = useState<SignInProblem | null>(storedProblem);
  // A problem the page opened with (a session that could not resume) is the
  // first thing to read: it sits under the title, not under the explanation.
  const [problemAtTop, setProblemAtTop] = useState(() => problem !== null);
  const [serverUrlError, setServerUrlError] = useState<string | null>(null);
  const [orgOpen, setOrgOpen] = useState(false);
  // S43 (critique P1) — beta newcomer path. A door recorded on the doors page
  // means "I'm new": the node's page creates the identity; choosing another
  // node moves behind a disclosure.
  const door = isBeta ? getBetaDoor() : null;
  const newcomer = door !== null;
  const [showServer, setShowServer] = useState(false);
  // The front door: main, staging and the plain dev build. The beta and the pilot
  // keep their own words and order.
  const frontDoor = !isBeta && !isPilot;
  // Which of the door's two buttons comes first: an invited person is most likely
  // new. Without an invitation nobody can join from here, and a page that opened with
  // a problem, or while a session is still kept (ResumeFailed.tsx), had a session on this device: those people have an account, and must not
  // be led to make a second.
  const [newFirst] = useState(() => invite !== null && problem === null && readStoredUser() === null);
  // The button that was pressed; until then, the first one. Both start the same sign-in: the node's own window offers making and
  // using a passkey, and takes no word from here about which. The choice
  // decides only which "What happens next" shows.
  const [asNew, setAsNew] = useState(newFirst);
  // A link to something inside, opened signed out: only its kind, never its title.
  const [opened] = useState(() => (invite ? null : openedLinkKind(window.location.pathname, import.meta.env.BASE_URL)));
  // "I use a different node" is replaced by the field it opens: focus goes to the field.
  const focusServerField = useRef(false);
  useEffect(() => {
    if (showServer && focusServerField.current) {
      focusServerField.current = false;
      document.getElementById('serverUrl')?.focus();
    }
  }, [showServer]);

  // The tab names the screen, and a screen change by the person's own choice
  // moves focus to its heading.
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const headingText = pilot
    ? pilot.title
    : isBeta
    ? newcomer ? t('beta.node.title', 'Create your account') : t('beta.node.titleReturning', 'Welcome back')
    : invite
    ? invite.by && invite.name
      ? t('council.c.door.invited', '{by} invites you to {name}', { by: invite.by, name: invite.name })
      : t('council.c.door.invitedUnnamed', 'You are invited to a community on Gloki')
    : t('login.title', 'Welcome to Gloki');
  useEffect(() => {
    document.title = `${headingText} | Gloki`;
    return () => {
      document.title = 'Gloki';
    };
  }, [headingText]);
  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
  }, [focusHeading]);

  // Clear the stored error after its initial value has been loaded into state.
  useEffect(() => {
    try {
      localStorage.removeItem('loginError');
      localStorage.removeItem('loginErrorFrom');
    } catch {
      /* storage blocked: nothing to clear */
    }
  }, []);

  const validateServerUrl = (value: string): string | null => {
    if (value.length === 0 || cleanNodeAddress(value) !== null) return null;
    if (value.includes('://') && !/^\s*https?:/i.test(value))
      return t('login.server.errorProtocol', 'The address must start with https:// or http://.');
    return pilot?.nodeAddressInvalid ?? t('login.server.errorInvalid', 'Enter a full address, like https://your-node.org.');
  };

  const isValid = serverUrl.length > 0 && validateServerUrl(serverUrl) === null;

  // Prepare the app's key for the chosen node before the click, so the click
  // opens the node's page at once (browsers allow a popup only right after a click).
  const prepareNode = (url: string) => {
    const node = cleanNodeAddress(url);
    if (node) openNode(node).catch(() => {});
  };
  useEffect(() => {
    // A session kept while its node was away is on that node: preparing another one would destroy it.
    prepareNode(serverUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Another tab's sign-out deleted the key this page prepared: prepare a new one, which the browser keeps.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== KEY_FORGOTTEN_KEY || e.newValue === null || isSigningIn) return;
      endSession();
      prepareNode(serverUrl);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [serverUrl, isSigningIn]);

  const handleServerUrlSelect = (url: string) => {
    setServerUrl(url);
    setShowHistory(false);
    prepareNode(url);
  };

  /**
   * S33 — organization sign-in. An organization signs in on its node like a
   * person does; what makes it an organization is the local record saved
   * alongside it, which `useOrganization` gates on.
   */
  const handleOrgLogin = async (input: OrganizationSignInInput) => {
    try {
      setProblem(null);
      setProblemAtTop(false);
      const url = cleanNodeAddress(serverUrl || DEFAULT_SERVER_URL) ?? serverUrl;
      // Save the org record only AFTER login resolves. Writing it first meant a
      // reload or closed tab mid-init left `gloki.organization` with no `user`,
      // and the next PERSON to sign in inherited an organization session.
      await login(url);
      saveOrganization({ name: input.name.trim(), type: input.type, country: input.country });
      notifyOrganizationChanged();
    } catch (error) {
      // Don't strand a half-made organization session on a failed login.
      clearOrganization();
      notifyOrganizationChanged();
      setProblem(signInProblem(error));
    }
  };

  /** `node` is the clean address (cleanNodeAddress): it is kept in the session, member lists, issues and invitations. */
  const signIn = async (node: string) => {
    try {
      setProblem(null);
      setProblemAtTop(false);
      // Signing in as a person clears any organization record left behind by
      // an abandoned org sign-in — otherwise this person would silently be
      // treated as an organization and find every stage blocked.
      clearOrganization();
      notifyOrganizationChanged();

      // Save server URL to history
      const newHistory = [node, ...serverUrlHistory.filter(url => url !== node)].slice(0, 10);
      setServerUrlHistory(newHistory);

      await login(node);
      // Kept only after the sign-in: it also says an account was used here (signedInHereBefore).
      localStorage.setItem('serverUrlHistory', JSON.stringify(newHistory));
    } catch (error) {
      setProblem(signInProblem(error));
    }
  };

  const handleLogin = async () => {
    const node = cleanNodeAddress(serverUrl);
    if (node) await signIn(node);
  };

  const problemWords: Record<SignInProblemKind, [string, string]> = {
    closed: [
      t('signin.error.closed.title', 'You closed the window before finishing'),
      pilot?.closedBody ?? t('signin.error.closed.body', 'You are not signed in. You can try again. If the window showed an error, check the date and time on this device. If they are right, the node may be down: try again in a few minutes.'),
    ],
    blocked: [
      t('signin.error.blocked.title', 'Your browser blocked the second window'),
      t('signin.error.blocked.body', 'Allow pop-ups for this page, then try again.'),
    ],
    unreachable: [
      pilot?.unreachableTitle ?? t('signin.error.unreachable.title', 'We cannot reach the node'),
      t('signin.error.unreachable.body', 'This is on our side or your connection, not something you did. Try again in a few minutes. If it goes on, write to {email}.', { email: CONTACT_EMAIL }),
    ],
    slowLine: [
      t('signin.error.slowLine.title', 'Your connection is too weak right now'),
      t('signin.error.slowLine.body', 'Your account began to load, then the connection stopped for too long. This happens on a weak or broken connection on your side. Your account is fine. Try again on Wi-Fi or where the signal is better.'),
    ],
    refused: [
      pilot?.refusedTitle ?? t('signin.error.refused.title', 'The node did not sign you in'),
      pilot?.refusedBody ?? t('signin.error.refused.body', 'Try again. If you chose a different node, check its address.'),
    ],
    declined: [
      t('signin.error.declined.title', 'You did not approve in the other window'),
      t('signin.error.declined.body', 'You are not signed in. You can try again.'),
    ],
    clock: [
      t('signin.error.clock.title', 'Check the date and time on this device'),
      t('signin.error.clock.body', 'They seem to be wrong, so Gloki could not load your account. Set them to automatic in the settings of your device, then reload this page. If they are right, write to {email}.', { email: CONTACT_EMAIL }),
    ],
    again: [
      t('signin.error.again.title', 'Please sign in again'),
      t('signin.error.again.body', 'Your session on this device ended.'),
    ],
    generic: [
      t('signin.error.generic.title', 'Sign-in did not work'),
      t('signin.error.generic.body', 'Try again. If it goes on, write to {email} and include the details below.', { email: CONTACT_EMAIL }),
    ],
  };

  // ── The pieces. In the beta and the pilot every explanation comes before the button; at the
  //    front door the buttons come first and the explanations follow (council plan, 25 Dec 2026). ──

  const nodeUrl = serverUrl || DEFAULT_SERVER_URL;

  // On a phone the node's page opens over Gloki and closes by itself (ibc-go web/static/approve.mjs).
  const firstStep = phone
    ? t('council.i.steps.phone1', 'A page from your node opens over Gloki. Your node is the small server that keeps your account.')
    : t('beta.node.steps.1', 'A second window opens. It belongs to your node, the small server that keeps your account.');
  const steps = (frontDoor ? asNew : newcomer)
    ? [
        firstStep,
        t('beta.node.steps.2', 'Your device asks for your fingerprint, face or PIN. That creates your passkey.'),
        t('beta.node.steps.3', 'The window asks if Gloki may use your account. If you approve, Gloki can post and comment for you without asking again. Then you come back here.'),
      ]
    : [
        firstStep,
        t('beta.node.steps.2Returning', 'Your device asks for your fingerprint, face or PIN.'),
        t('beta.node.steps.3Returning', 'If the window asks whether Gloki may use your account, approve. Then you come back here.'),
      ];

  const stepsBlock = (
    <section className={styles.block} aria-labelledby="signin-steps">
      <h2 id="signin-steps" className={styles.blockTitle}>
        {t('beta.node.steps.title', 'What happens next')}
      </h2>
      <ol className={styles.steps}>
        {steps.map((text, i) => (
          <li key={i} className={styles.step}>
            <span className={styles.stepNumber} aria-hidden>
              {i + 1}
            </span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
    </section>
  );

  const nodeRow = (
    <div className={styles.nodeRow}>
      <span className={styles.nodeLabel}>{pilot?.nodeLabel ?? t('beta.node.host.label', 'Your node')}</span>
      <span className={styles.nodeHost}>{hostOf(nodeUrl)}</span>
      {isDefaultNode(nodeUrl) && (
        <span className={styles.nodeNote}>{pilot?.nodeDefault ?? t('beta.node.host.default', 'The Gloki team runs this node.')}</span>
      )}
    </div>
  );

  // Said plainly before the click, not folded away. A returning person already
  // has a passkey, so only the first line concerns them.
  const knowBlock = (
    <section className={styles.block} aria-labelledby="signin-know">
      <h2 id="signin-know" className={styles.blockTitle}>
        {t('beta.node.know.title', 'Before you start')}
      </h2>
      <p className={styles.know}>
        {pilot?.nodeReads ?? nodeReads(t)}
      </p>
      {(newcomer || !isBeta) && keeper && (
        <p className={styles.know}>
          {keeper === 'apple'
            ? t('council.i.keeper.apple', 'Your passkey is kept in Apple’s Passwords. With iCloud Keychain on, it is also on your other Apple devices and comes back on a new iPhone.')
            : t('council.i.keeper.google', 'Your passkey is kept in Google Password Manager. A new Android phone signed in to the same Google account gets it back.')}
        </p>
      )}
      {(newcomer || !isBeta) && (
        <p className={styles.know}>
          {t('beta.node.know.lost', 'If you lose your passkey, there is no way back into this account yet.')}
        </p>
      )}
      {frontDoor && usedBefore && (
        <p className={styles.know}>
          {t('council.c.door.otherPerson', 'Did someone else use Gloki on this device before you? Your node’s window may still show their account. Open your node’s own page, press “Sign out” there, then come back here.')}{' '}
          <a href={cleanNodeAddress(nodeUrl) ?? DEFAULT_SERVER_URL} target="_blank" rel="noopener noreferrer">
            {t('council.c.door.openNode', 'Open {host}', { host: hostOf(nodeUrl) })}
          </a>
        </p>
      )}
    </section>
  );

  const serverField = (
    <div className={styles.inputGroup}>
      <label htmlFor="serverUrl" className={styles.fieldLabel}>
        <Server size={18} aria-hidden />
        {pilot ? pilot.nodeAddress : isBeta ? t('login.node.address', 'Node address') : t('login.node.label', 'Address of your node')}
      </label>
      <p id="serverUrl-hint" className={styles.fieldHint}>
        {t('login.node.hint', 'Most people never need to change this.')}
      </p>
      <div
        className={styles.inputWithDropdown}
        onBlur={(e) => {
          // Close only when focus leaves the field + dropdown entirely, so keyboard
          // users can Tab into the history options without the list vanishing.
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setShowHistory(false);
        }}
      >
        <input
          id="serverUrl"
          type="url"
          value={serverUrl}
          onChange={(e) => {
            setServerUrl(e.target.value);
            setShowHistory(false);
          }}
          onFocus={() => setShowHistory(true)}
          onBlur={() => {
            setServerUrlError(validateServerUrl(serverUrl));
            prepareNode(serverUrl);
          }}
          placeholder={t('login.server.placeholder', 'https://your-server.com')}
          className={styles.input}
          autoComplete="off"
          aria-describedby="serverUrl-hint"
          aria-invalid={serverUrlError ? true : undefined}
          disabled={isSigningIn}
        />
        {showHistory && serverUrlHistory.length > 0 && (
          <div className={styles.historyDropdown}>
            {serverUrlHistory.map((url, index) => (
              <button
                key={index}
                type="button"
                className={styles.historyItem}
                // onMouseDown fires before the input's blur (mouse, browser-safe);
                // onClick covers keyboard activation (Enter/Space) once focused.
                onMouseDown={() => handleServerUrlSelect(url)}
                onClick={() => handleServerUrlSelect(url)}
              >
                {url}
              </button>
            ))}
          </div>
        )}
      </div>
      {serverUrlError && (
        <div className={styles.fieldError} role="alert">
          {serverUrlError}
        </div>
      )}
    </div>
  );

  const problemBlock = problem && !isSigningIn && (
    <div className={styles.problem} role="alert">
      <AlertCircle size={24} aria-hidden className={styles.problemIcon} />
      <div className={styles.problemWords}>
        <p className={styles.problemTitle}>{problemWords[problem.kind][0]}</p>
        <p className={styles.problemBody}>{problemWords[problem.kind][1]}</p>
        {problem.detail && (
          <details className={styles.problemDetails}>
            <summary>{t('signin.error.details', 'Technical details')}</summary>
            <code>{problem.detail}</code>
          </details>
        )}
      </div>
      <button
        type="button"
        className={styles.problemDismiss}
        onClick={() => setProblem(null)}
        aria-label={t('common.dismiss', 'Dismiss')}
      >
        <X size={18} aria-hidden />
      </button>
    </div>
  );

  const waitingBlock = isSigningIn && (
    <div className={styles.waiting} role="status">
      <p className={styles.waitingTitle}>{t('beta.node.waiting.title', 'Finish in the other window')}</p>
      <p className={styles.waitingBody}>
        {phone
          ? pilot?.waitingPhone ?? t('council.i.waiting.phone', 'Approve on your node’s page with your passkey. It closes by itself and brings you back here. It can take up to half a minute before you can approve.')
          : t('beta.node.waiting.body', 'Gloki opened a second window. Approve there with your passkey, then come back here. If you do not see it, look behind this window. It can take up to half a minute before you can approve.')}
      </p>
    </div>
  );

  const mainLabel = isSigningIn
    ? t('beta.node.waiting.button', 'Waiting for the other window…')
    : pilot
      ? pilot.go
      : newcomer
        ? t('beta.node.create', 'Create my account')
        : t('beta.node.signIn', 'Sign in with my passkey');

  const mainButton = (
    <Button
      type="button"
      variant="primary"
      size="lg"
      fullWidth
      // While the other window is open the button waits but is not `disabled`:
      // focus stays on it, so a keyboard user is not sent to the top of the page.
      onClick={isSigningIn ? undefined : handleLogin}
      disabled={!isValid}
      aria-disabled={isSigningIn || undefined}
      rightIcon={!isSigningIn ? <ArrowRight size={20} /> : undefined}
    >
      {mainLabel}
    </Button>
  );

  // "I use a different node", or the field it opened.
  const nodeSwitch = showServer ? (
    serverField
  ) : (
    <button
      type="button"
      className={styles.textButton}
      onClick={() => {
        focusServerField.current = true;
        setShowServer(true);
      }}
      disabled={isSigningIn}
    >
      {pilot?.otherNode ?? t('beta.node.serverToggle', 'I use a different node')}
    </button>
  );

  const doorButton = (forNew: boolean, first: boolean) => {
    const waiting = isSigningIn && asNew === forNew;
    return (
      <Button
        type="button"
        variant={first ? 'primary' : 'secondary'}
        size="lg"
        fullWidth
        // As mainButton: it waits without being `disabled`, so focus stays where it is.
        onClick={isSigningIn ? undefined : () => { setAsNew(forNew); void handleLogin(); }}
        disabled={!isValid}
        aria-disabled={isSigningIn || undefined}
      >
        {waiting
          ? t('beta.node.waiting.button', 'Waiting for the other window…')
          : forNew
            ? t('council.c.door.makeAccount', 'Make my account')
            : t('council.c.door.haveAccount', 'I already have an account')}
      </Button>
    );
  };

  const openedWords = opened && {
    issue: t('council.c.door.openedIssue', 'You opened a link to an issue. Sign in to see it.'),
    community: t('council.c.door.openedCommunity', 'You opened a link to a community. Sign in to see it.'),
    result: t('council.c.door.openedResult', 'You opened a link to a result. Sign in to see it.'),
  }[opened];

  // The home screen and passkey hints, above the buttons. Not while the node's window is open.
  // The beta keeps its own page (not published since 22 Dec 2026); the pilot's invitation page
  // shows the icon itself (InviteWelcome), so here the pilot gets only the paste field.
  const homeScreenBlock = !isSigningIn && !isBeta && (
    <Suspense fallback={null}>
      {pasteHere && <PasteLink />}
      {homeFirst && !pilot && (
        <HomeScreenFirst
          place={place}
          link={invite ? invitationToCopy() ?? window.location.href : undefined}
          onStay={() => setHomeFirst(false)}
        />
      )}
      {phone && <PasskeyCheck />}
    </Suspense>
  );

  const frontDoorPage = () => (
    <>
      <div className={styles.explain}>
        <h1 className={styles.h1} tabIndex={-1} ref={headingRef}>{headingText}</h1>
        {problemAtTop && problemBlock}
        {openedWords && <p className={styles.lead}>{openedWords}</p>}
        {/* An invited person whose session ended reads that above; "make an account" is not for them. */}
        {(!invite || newFirst) && (
          <p className={styles.lead}>
            {invite
              ? t('council.c.door.invitedLead', 'Make an account, then you come back here to join.')
              : t('council.c.door.lead', 'Gloki is open in an early version. You join a community through an invitation from a member: open the link you were sent.')}
          </p>
        )}
      </div>

      <div className={styles.act}>
        <Suspense fallback={null}><InAppHint /></Suspense>
        {homeScreenBlock}
        {!problemAtTop && problemBlock}
        {waitingBlock}
        <div className={styles.choices}>
          {doorButton(newFirst, true)}
          {doorButton(!newFirst, false)}
        </div>
        {nodeRow}
        {nodeSwitch}
      </div>

      <div className={styles.more}>
        {stepsBlock}
        <div className={styles.moreColumn}>
          {knowBlock}
          <section className={styles.block} aria-labelledby="signin-how">
            <div className={styles.titleRow}>
              <h2 id="signin-how" className={styles.blockTitle}>{t('login.help.title', 'How Gloki works')}</h2>
              <InfoDisclosure className={styles.infoTrigger} size="md" label={t('login.help.title', 'How Gloki works')}>
                <div className={styles.helpBody}>
                  {/* The acts that ask every time are the `exclude` lists in services/contractSources.ts. */}
                  <p>{t('council.c.help.node', 'A node is a small server that keeps your account. There is no password: you sign in with a passkey, a key kept on your device. Your node asks once if you trust Gloki. After that, Gloki can post, join communities and comment for you. Some acts ask for your passkey every time. Among them: your ballot when the vote is not secret, a vouch, agreeing with a result, moving an issue on, naming a co-author, and letting a person into a members-only community or inviting them.')}</p>
                  <p>{t('council.c.help.server', 'Use the node already chosen here, unless you have an account on another one.')}</p>
                </div>
              </InfoDisclosure>
            </div>
            <StageStrip short />
          </section>
          {/* S33 — the other kind of actor. Organizations don't deliberate or
              vote; they respond to mandates communities have already decided.
              Kept as a quiet secondary path so the person flow stays primary.
              S42: hidden in the beta — "organisation" is one of its doors.
              Hidden on the main site too (src/features.ts): answering works in the demo only. */}
          {has('organizations') && (
            <div className={styles.orgRow}>
              <span className={styles.orgDivider}>{t('login.or', 'or')}</span>
              <button type="button" className={styles.orgButton} onClick={() => setOrgOpen(true)} disabled={isSigningIn}>
                <Building2 size={18} aria-hidden />
                {t('login.orgCta', 'Sign in as an organisation')}
              </button>
              <p className={styles.orgHint}>
                {t('login.orgHint', 'For organisations that want to read finished mandates. Answering one works in the demo only for now. They do not vote.')}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* The same tab, so "Back" returns to this address, an invitation's key included. Not while
          the other window is open: signing in would then finish on the wrong page. */}
      <p className={styles.footLink}>
        <Link to="/identity/keeps" aria-disabled={isSigningIn || undefined} onClick={(e) => { if (isSigningIn) e.preventDefault(); }}>
          {t('council.c.keeps.title', 'What Gloki keeps')}
        </Link>
      </p>
    </>
  );

  return (
    <div className={styles.page}>
      <SignedOutTop wide />
      <main id="main" className={styles.wrap}>
        {/* The doors page owns the way back; it sits where "back" is looked for, not under the main button. */}
        {onBack && (
          <div className={styles.backRow}>
            <Button type="button" variant="ghost" leftIcon={<ArrowLeft size={18} />} onClick={onBack} disabled={isSigningIn} className={styles.back}>
              {t('common.back', 'Back')}
            </Button>
          </div>
        )}

        {frontDoor ? frontDoorPage() : (<>
        <div className={styles.explain}>
          {pilot ? (
            // Pilot: the invite's own words, and nothing about the pathway.
            <>
              <h1 className={styles.h1} tabIndex={-1} ref={headingRef}>
                {headingText}
              </h1>
              {problemAtTop && problemBlock}
              {pilot.fromIcon && <p className={styles.lead}>{pilot.fromIcon}</p>}
              <p className={styles.lead}>{pilot.lead}</p>
              {/* No invite waiting: say what this site is before an account is made. */}
              {!pilot.invited && <InviteOnlyNote signedOut />}
            </>
          ) : (
            <>
              <h1 className={styles.h1} tabIndex={-1} ref={headingRef}>
                {headingText}
              </h1>
              {problemAtTop && problemBlock}
              {newcomer && door && (
                <p className={styles.joiningAs}>
                  {t('beta.node.joiningAs', 'Your choice: {kind}', { kind: accountKindLabel(t, door) })}
                </p>
              )}
              <p className={styles.lead}>
                {newcomer
                  ? t('beta.node.lead', 'Gloki has no passwords. You use a passkey, which is usually the fingerprint, face or PIN that already unlocks this device. Your fingerprint, face or PIN is never sent to Gloki.')
                  : t('beta.node.leadReturning', 'Sign in with the passkey you made when you joined.')}
              </p>
              {stepsBlock}
            </>
          )}
        </div>

        <div className={styles.act}>
          {homeScreenBlock}
          {nodeRow}
          {knowBlock}
          {!problemAtTop && problemBlock}
          {waitingBlock}
          {mainButton}
          {nodeSwitch}
        </div>
        </>)}

        <ProvenanceLine as="footer" className={styles.provenance} />
      </main>

      <OrganizationSignIn
        isOpen={orgOpen}
        onClose={() => setOrgOpen(false)}
        onSubmit={handleOrgLogin}
        submitting={isSigningIn}
      />
    </div>
  );
};

export default LoginPage;
