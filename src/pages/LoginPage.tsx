import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/useAuth';
import { Server, ArrowRight, Building2, AlertCircle, X } from 'lucide-react';
import { useT } from '../i18n';
import { Button, InfoDisclosure, LanguageSwitcher, StageStrip } from '../components/shared';
import OrganizationSignIn, { type OrganizationSignInInput } from '../components/organization/OrganizationSignIn';
import { saveOrganization, clearOrganization } from '../services/organizationActor';
import { notifyOrganizationChanged } from '../hooks/useOrganization';
import { isBeta, SHOW_LANGUAGES } from '../appMode';
import { getBetaDoor } from '../components/onboarding/betaDoor';
import { openNode } from '../services/ibc';
import { APPLICATION_SERVER_URL } from '../services/applicationServer';
import { CONTACT_EMAIL } from '../components/identity/projectLinks';
import styles from './LoginPage.module.scss';

// The node the login suggests: the application account's own node.
const DEFAULT_SERVER_URL = APPLICATION_SERVER_URL;

/** Why a sign-in did not work, in the few kinds the page can explain. */
type SignInProblemKind = 'closed' | 'blocked' | 'unreachable' | 'refused' | 'declined' | 'again' | 'generic';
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
  if (text.includes('did not approve')) return { kind: 'declined' };
  if (text.includes('did not sign you in')) return { kind: 'refused' };
  if (error instanceof TypeError || /failed to fetch|networkerror|load failed|timed? ?out/.test(text)) {
    return { kind: 'unreachable', detail };
  }
  return { kind: 'generic', detail };
}

/** The reason a session ended on its own (AuthContext leaves it in localStorage), read once. */
function storedProblem(): SignInProblem | null {
  const stored = localStorage.getItem('loginError');
  if (stored === null) return null;
  const problem = signInProblem(stored);
  // A stored session that could not resume: the person only has to sign in again.
  return problem.kind === 'generic' ? { kind: 'again' } : problem;
}

interface LoginPageProps {
  /** S42 — beta only: the doors page renders this as its sign-in screen and owns "Back". */
  onBack?: () => void;
}

const LoginPage: React.FC<LoginPageProps> = ({ onBack }) => {
  const { login, isSigningIn } = useAuth();
  const t = useT();
  const [serverUrl, setServerUrl] = useState(DEFAULT_SERVER_URL);
  const [serverUrlHistory, setServerUrlHistory] = useState<string[]>(() => {
    const history = localStorage.getItem('serverUrlHistory');
    let historyArray: string[] = [];

    if (history) {
      try {
        historyArray = JSON.parse(history);
      } catch {
        historyArray = [];
      }
    }

    return historyArray.includes(DEFAULT_SERVER_URL)
      ? [DEFAULT_SERVER_URL, ...historyArray.filter(url => url !== DEFAULT_SERVER_URL)]
      : [DEFAULT_SERVER_URL, ...historyArray];
  });
  const [showHistory, setShowHistory] = useState(false);
  const [problem, setProblem] = useState<SignInProblem | null>(storedProblem);
  const [serverUrlError, setServerUrlError] = useState<string | null>(null);
  const [orgOpen, setOrgOpen] = useState(false);
  // S43 (critique P1) — beta newcomer path. A door recorded on the doors page
  // means "I'm new": the node's page creates the identity; choosing another
  // node moves behind a disclosure.
  const door = isBeta ? getBetaDoor() : null;
  const newcomer = door !== null;
  const [showServer, setShowServer] = useState(!isBeta);

  // Clear the stored error after its initial value has been loaded into state.
  useEffect(() => {
    localStorage.removeItem('loginError');
  }, []);

  const validateServerUrl = (value: string): string | null => {
    if (value.length === 0) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:')
        return t('login.server.errorProtocol', 'Server URL must use http or https.');
      return null;
    } catch {
      return t('login.server.errorInvalid', 'Please enter a valid URL (e.g. https://your-server.com).');
    }
  };

  const isValid = serverUrl.length > 0 && validateServerUrl(serverUrl) === null;

  // Prepare the app's key for the chosen node before the click, so the click
  // opens the node's page at once (browsers allow a popup only right after a click).
  const prepareNode = (url: string) => {
    if (validateServerUrl(url) === null && url) openNode(url).catch(() => {});
  };
  useEffect(() => {
    prepareNode(DEFAULT_SERVER_URL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      const url = serverUrl || DEFAULT_SERVER_URL;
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

  const signIn = async () => {
    try {
      setProblem(null);
      // Signing in as a person clears any organization record left behind by
      // an abandoned org sign-in — otherwise this person would silently be
      // treated as an organization and find every stage blocked.
      clearOrganization();
      notifyOrganizationChanged();

      // Save server URL to history
      const newHistory = [serverUrl, ...serverUrlHistory.filter(url => url !== serverUrl)].slice(0, 10);
      setServerUrlHistory(newHistory);
      localStorage.setItem('serverUrlHistory', JSON.stringify(newHistory));

      await login(serverUrl);
    } catch (error) {
      setProblem(signInProblem(error));
    }
  };

  const handleLogin = async () => {
    if (isValid) await signIn();
  };

  const problemWords: Record<SignInProblemKind, [string, string]> = {
    closed: [
      t('signin.error.closed.title', 'You closed the window before finishing'),
      t('signin.error.closed.body', 'You are not signed in. You can try again. If the window showed an error, the node may be down. Try again in a few minutes.'),
    ],
    blocked: [
      t('signin.error.blocked.title', 'Your browser blocked the second window'),
      t('signin.error.blocked.body', 'Allow pop-ups for this page, then try again.'),
    ],
    unreachable: [
      t('signin.error.unreachable.title', 'We cannot reach the node'),
      t('signin.error.unreachable.body', 'This is on our side or your connection, not something you did. Try again in a few minutes. If it goes on, write to {email}.', { email: CONTACT_EMAIL }),
    ],
    refused: [
      t('signin.error.refused.title', 'The node did not sign you in'),
      t('signin.error.refused.body', 'Try again. If you chose a different node, check its address.'),
    ],
    declined: [
      t('signin.error.declined.title', 'You did not approve in the other window'),
      t('signin.error.declined.body', 'You are not signed in. You can try again.'),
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

  const doorLead: Record<string, string> = {
    person: t('beta.node.door.person', 'Joining as a person. Gloki has no passwords: your node creates your identity with a passkey.'),
    organisation: t('beta.node.door.organisation', 'Joining as an organisation. Gloki has no passwords: your node creates your identity with a passkey.'),
    contributor: t('beta.node.door.contributor', 'Joining as a node contributor. Gloki has no passwords: your node creates your identity with a passkey.'),
  };

  return (
    <div className={`${styles.container} ${isBeta ? styles.containerBeta : ''}`}>
      <div className={styles.card}>
        {/* Pre-auth language switcher (a11y finding #11) — reachable before
            any English copy, so non-English speakers can switch first. */}
        {SHOW_LANGUAGES && (
          <div className={styles.langRow}>
            <LanguageSwitcher />
          </div>
        )}
        <div className={styles.header}>
          {/* Task-first: the login action is screen one; the warm-up explainer
              prose lives behind the (i) next to the title. */}
          <div className={styles.titleRow}>
            <h1>{isBeta ? t('beta.node.title', 'Your node') : t('login.title', 'Welcome to Gloki')}</h1>
            <InfoDisclosure
              className={styles.infoTrigger}
              size="md"
              label={t('login.help.title', 'How Gloki works')}
            >
              <div className={styles.helpBody}>
                <p>{t('login.help.node', 'Gloki has no passwords. Your node, your own digital agent on the network, keeps your identity. When you sign in, your node asks you once to trust Gloki. After that, Gloki can post, join and comment in your name without asking again. Your final vote, backing a mandate, moving an initiative to its next stage, vouching for someone and a few other acts still ask for your passkey each time. New here? Your node creates your identity.')}</p>
                <p>{t('login.help.server', 'The default node is already set for you. Use another one if you run your own.')}</p>
              </div>
            </InfoDisclosure>
          </div>
          <p>
            {newcomer && door
              ? doorLead[door]
              : isBeta
                ? t('beta.node.lead', 'Gloki has no passwords. Sign in on your node with your passkey, or create your identity there.')
                : t('login.subtitle', 'Global direct democracy — your voice, alongside people across the world.')}
          </p>
        </div>

        {/* The five governance stages — pipeline context before the user even
            logs in (Wave 5c). The login card's mobile padding is trimmed in
            LoginPage.module.scss so all five labelled stages fit at 360px.
            S42: hidden in the beta, which has no pipeline. */}
        {!isBeta && <StageStrip />}

        <div className={styles.form}>
          {isBeta && !showServer && (
            <Button type="button" variant="ghost" fullWidth onClick={() => setShowServer(true)} disabled={isSigningIn}>
              {t('beta.node.serverToggle', 'Use a different node')}
            </Button>
          )}
          {showServer && <div className={styles.inputGroup}>
            <label htmlFor="serverUrl">
              <Server size={20} />
              {t('login.node.label', 'Your node')}
              <span className={styles.fieldHint}>{t('login.node.hint', 'The default node is already selected. Most people never need to change this.')}</span>
            </label>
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
                className="input-field"
                autoComplete="off"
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
            {serverUrlError && <div className={styles.fieldError} role="alert">{serverUrlError}</div>}
          </div>}

          {problem && !isSigningIn && (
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
          )}

          {/* One-click trust (ibc 0.2.0): this click is also the one approval that
              lets the node sign for the person, so say it before the click. */}
          <p className={styles.trustNote}>
            {t('login.trust.note', 'Your node will ask you once to trust Gloki. After that, Gloki acts in your name without asking. Your final vote, backing a mandate, a vouch and a few other acts still ask for your passkey.')}
          </p>

          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            onClick={handleLogin}
            disabled={!isValid || isSigningIn}
            rightIcon={!isSigningIn ? <ArrowRight size={20} /> : undefined}
            className={styles.loginButton}
          >
            {isSigningIn
              ? t('beta.node.waiting.button', 'Waiting for the other window…')
              : newcomer
                ? t('beta.node.create', 'Create my identity on my node')
                : t('login.connect', 'Sign in with my node')}
          </Button>

          {isSigningIn && (
            <div className={styles.waiting} role="status">
              <p className={styles.waitingTitle}>{t('beta.node.waiting.title', 'Finish in the other window')}</p>
              <p className={styles.waitingBody}>
                {t('beta.node.waiting.body', 'Gloki opened a second window. Approve there with your passkey, then come back here. If you do not see it, look behind this window.')}
              </p>
            </div>
          )}

          {/* S42 — beta: the doors page owns the way back. */}
          {onBack && (
            <Button type="button" variant="ghost" fullWidth onClick={onBack} disabled={isSigningIn}>
              {t('common.back', 'Back')}
            </Button>
          )}

          {/* S33 — the other kind of actor. Organizations don't deliberate or
              vote; they respond to mandates communities have already decided.
              Kept as a quiet secondary path so the person flow stays primary.
              S42: hidden in the beta — "organisation" is one of its doors. */}
          {!isBeta && <div className={styles.orgRow}>
            <span className={styles.orgDivider}>{t('login.or', 'or')}</span>
            <button
              type="button"
              className={styles.orgButton}
              onClick={() => setOrgOpen(true)}
              disabled={isSigningIn}
            >
              <Building2 size={18} aria-hidden />
              {t('login.orgCta', 'Sign in as an organization')}
            </button>
            <p className={styles.orgHint}>
              {t('login.orgHint', 'For bodies that want to endorse or act on finished mandates — not to take part in the vote.')}
            </p>
          </div>}
        </div>
      </div>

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
