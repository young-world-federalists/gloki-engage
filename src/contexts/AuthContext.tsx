import React, { useCallback, useState, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { initializeUser, setCurrentUser, clearUser, fetchContracts } from '../store/slices/userSlice';
import type { AppDispatch, RootState } from '../store';
import { buildFlowContractsScope, hydrateContracts } from '../components/collaboration/flows/shared/flowContractsSlice';
import { setDigitalAgentScope } from '../components/identity/agent/digitalAgentStore';
import { buildNotificationsScope, hydrateNotifications } from '../store/slices/notificationsSlice';
import { hydratePreferences } from '../store/slices/preferencesSlice';
import { eventStreamService } from '../services/eventStream';
import { endSession, resume, signIn, signOut } from '../services/ibc';
import { isUnreachable, resumeFailure, type ResumeFailure } from '../services/errorText';
import { KEY_FORGOTTEN_KEY, parseStoredUser, readStoredUser, type StoredUser } from '../services/storedUser';
import { forgetInvite } from '../utils/inviteMessage';
import { keepInvitePage, noteSignOut } from '../utils/inviteHistory';
// The one small module, not the pilot's whole facade: this file is in every build's first load.
import { forgetInvite as forgetRoundInvite } from '../services/pilot/invite';
import { forgetTapped } from '../components/pilot/join/tapped';
import { clearOrganization } from '../services/organizationActor';
import { notifyOrganizationChanged } from '../hooks/useOrganization';
import { clearAllDrafts } from '../services/drafts';
import { clearPendingAsk } from '../components/identity/verification/pendingAsk';
import { setBetaDoor } from '../components/onboarding/betaDoor';
import { startNotificationRuntime } from '../services/notifications';
import { pushOffered } from '../services/push/config';
import { AuthContext, type AuthContextType } from './useAuth';
import { getStoredLocale, translate } from '../i18n';

/** Writes an entry of the browser's storage (null removes it). Storage that is blocked keeps nothing, and that is not a failure. */
function store(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* the browser keeps nothing: a reload asks to sign in again */
  }
}

/** Tells this browser's other tabs that the person signed out here. Written and removed at once: only the event matters. */
const SIGNED_OUT_KEY = 'gloki.signedOut';

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [storedUser] = useState(readStoredUser);
  // True only while a stored session is being resumed on app load.
  const [isLoading, setIsLoading] = useState(storedUser !== null);
  // True while a click sign-in waits for the node's window. It is separate from
  // isLoading so the page that started the sign-in stays mounted (App.tsx swaps
  // the page for a spinner on isLoading) and can say what went wrong.
  const [isSigningIn, setIsSigningIn] = useState(false);
  const dispatch = useDispatch<AppDispatch>();
  const initializationRef = useRef(false);
  
  // Get user data from Redux
  const user = useSelector((state: RootState) => state.user);
  const isAuthenticated = !!(user.publicKey && user.serverUrl);

  useEffect(() => {
    const flowScopeKey = user.publicKey && user.serverUrl
      ? buildFlowContractsScope(user.serverUrl, user.publicKey)
      : null;
    const notificationsScopeKey = user.publicKey && user.serverUrl
      ? buildNotificationsScope(user.serverUrl, user.publicKey)
      : null;
    dispatch(hydrateContracts({ scopeKey: flowScopeKey }));
    // Same scope key for the Digital Agent trust-graph store — without this,
    // one identity's vouch data leaks into every other identity that logs in
    // on the same browser (these keys used to be global).
    setDigitalAgentScope(flowScopeKey);
    dispatch(hydrateNotifications({ scopeKey: notificationsScopeKey }));
    dispatch(hydratePreferences({ agent: user.publicKey }));
    if (!user.publicKey || !user.serverUrl) return undefined;
    return startNotificationRuntime({ serverUrl: user.serverUrl, publicKey: user.publicKey });
  }, [dispatch, user.publicKey, user.serverUrl]);

  // Refresh the contracts list whenever the user deploys or joins a contract
  // (one listener for the app's lifetime).
  useEffect(() => {
    const refreshContracts = () => dispatch(fetchContracts());
    eventStreamService.addEventListener('deploy_contract', refreshContracts);
    eventStreamService.addEventListener('join_contract', refreshContracts);
    return () => {
      eventStreamService.removeEventListener('deploy_contract', refreshContracts);
      eventStreamService.removeEventListener('join_contract', refreshContracts);
    };
  }, [dispatch]);

  // The stored session could not be resumed because the node gave no answer, the line was too slow, or this device's clock is wrong (ResumeFailed.tsx).
  const [resumeFailed, setResumeFailed] = useState<ResumeFailure | null>(null);

  // Restores the stored session: silently, if this browser's app still acts for
  // the stored agent on the stored node. If not, falls back to the login page, which
  // shows why (its `loginError`); while the node gives no answer, to a page that tries again.
  const resumeSession = useCallback((storedUser: StoredUser) => {
    setResumeFailed(null);
    setIsLoading(true);
    resume(storedUser.serverUrl, storedUser.publicKey)
      .then(async (ok) => {
        if (!ok) throw new Error(translate(getStoredLocale(), 'login.error.signInAgain', 'Please sign in again.'));
        dispatch(setCurrentUser(storedUser));
        await dispatch(initializeUser()).unwrap();
      })
      .catch((err) => {
        // Meanwhile another tab signed someone else in: that session is theirs, not
        // this tab's to end, and this page is about to reload as them.
        const kept = readStoredUser();
        const replaced = kept !== null && kept.publicKey.toLowerCase() !== storedUser.publicKey.toLowerCase();
        const message = err instanceof Error ? err.message : String(err);
        // A node that does not answer is not a session that ended: the stored
        // session stays, and can be tried again once the node is back. Any other
        // failure drops it. (The same test as the sign-in page's "unreachable".)
        const failure = resumeFailure(err);
        if (!failure && !replaced) store('user', null);
        if (failure && !replaced) {
          console.error('[AuthContext] The stored session was not resumed:', err);
          setResumeFailed(failure);
        } else if (!replaced) {
          store('loginError', message);
          store('loginErrorFrom', null);
        }
        endSession();
        // They have an account: the sign-in page must not offer to create one.
        setBetaDoor(null);
        dispatch(setCurrentUser(null));
      })
      .finally(() => setIsLoading(false));
  }, [dispatch]);

  // Once, on app load.
  useEffect(() => {
    if (!storedUser || initializationRef.current) return;
    initializationRef.current = true;
    resumeSession(storedUser);
  }, [resumeSession, storedUser]);

  const retryResume = useCallback(() => {
    const kept = readStoredUser();
    if (kept) resumeSession(kept);
    else setResumeFailed(null);
  }, [resumeSession]);
  const leaveResume = useCallback(() => setResumeFailed(null), []);

  // The browser is online again: once more by itself.
  useEffect(() => {
    if (!resumeFailed) return undefined;
    window.addEventListener('online', retryResume, { once: true });
    return () => window.removeEventListener('online', retryResume);
  }, [resumeFailed, retryResume]);

  // Another tab signed out, or signed in as someone else: this one must not go
  // on reading and posting as the person before. A fresh page starts as the
  // browser now stands. A session another tab could not resume says nothing
  // about this one, so an entry that is only gone is left alone.
  const here = user.publicKey ?? (isLoading || resumeFailed ? storedUser?.publicKey : null);
  useEffect(() => {
    if (!here) return undefined;
    // This reload is the one that counts: it drops the drafts first (utils/inviteHistory.ts has one for signed-out pages).
    const letGo = keepInvitePage();
    const me = here.toLowerCase();
    const onStorage = (e: StorageEvent) => {
      const now = e.key === 'user' ? parseStoredUser(e.newValue) : null;
      const signedOut = e.key === SIGNED_OUT_KEY && e.newValue !== null;
      if (!signedOut && (!now || now.publicKey.toLowerCase() === me)) return;
      endSession();
      clearPendingAsk();
      forgetTapped();
      clearAllDrafts();
      window.location.reload();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      letGo();
    };
  }, [here]);

  // From a click: the user signs in on their node's page (a popup), which
  // creates their identity there if they are new.
  const login = async (serverUrl: string) => {
    // Until the node's window has answered, the signed-out page stays on screen
    // and shows its own waiting and error states.
    let signedIn: string | null = null;
    // A sign-out in another tab does not reload this page under the node's window.
    const letGo = keepInvitePage();
    try {
      setIsSigningIn(true);
      const publicKey = await signIn(serverUrl);
      signedIn = publicKey;
      // Signed in. From here the app shows its loading screen while the account
      // loads, as it does when a stored session resumes.
      setIsLoading(true);
      dispatch(setCurrentUser({ publicKey, serverUrl }));
      await dispatch(initializeUser()).unwrap();
      store('user', JSON.stringify({ publicKey, serverUrl }));
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      // After the node answered, the signed-out page has left the screen and
      // mounts again now: leave it the reason, the way a failed resume does.
      if (signedIn) {
        endSession();
        // They approved, and only the node fell silent: keep who they are and on
        // which node, as a failed resume does. The page then stays on that node
        // (another one would replace the key they approved), and a reload resumes.
        if (isUnreachable(error)) store('user', JSON.stringify({ publicKey: signedIn, serverUrl }));
        store('loginError', error.message);
        // Not a session that ended: the page must not say "sign in again".
        store('loginErrorFrom', 'login');
      }
      dispatch(setCurrentUser(null));
      throw error;
    } finally {
      letGo();
      setIsSigningIn(false);
      setIsLoading(false);
    }
  };

  const logout = () => {
    store('user', null);
    // Before the other tabs hear of it. Back then finds no invitation opened until now, its key included.
    noteSignOut();
    store(SIGNED_OUT_KEY, String(Date.now()));
    store(SIGNED_OUT_KEY, null);
    // An invitation not finished yet can hold a key that lets one person in: not for the next person.
    forgetInvite();
    forgetRoundInvite();
    forgetTapped();
    // The person a newcomer came to ask is kept for the tab: not for the next person.
    clearPendingAsk();
    // The door they joined through is spent. Left behind, it would open "Create
    // your account" for someone who has one, and they would make a second.
    setBetaDoor(null);

    // S33: the organization record outlives `user` unless we drop it here —
    // the next person to sign in on this device would inherit the org session
    // and find every stage blocked.
    clearOrganization();
    notifyOrganizationChanged();

    dispatch(clearUser());
    // What was typed and not sent is kept per tab: not for the next person.
    clearAllDrafts();
    // The services keep what they read for this person in memory (reader
    // passes of members-only communities, issues entered, the verification
    // list): a fresh page is the one place that drops all of it, so the next
    // person to sign in on this device starts with none of it.
    // Push notifications are forgotten first: they belong to this person, not to
    // the next one here. It gives up by itself and never keeps anyone signed in.
    const forgotten = pushOffered()
      ? Promise.race([
        import('../services/push/device').then((device) => device.forgetOnSignOut()).catch(() => {}),
        new Promise<void>((resolve) => setTimeout(resolve, 4000)),
      ])
      : Promise.resolve();
    void forgotten.then(signOut).finally(() => {
      store(KEY_FORGOTTEN_KEY, String(Date.now()));
      store(KEY_FORGOTTEN_KEY, null);
      clearAllDrafts(); // again: a form closing may have kept its words
      window.location.reload();
    });
  };

  const value: AuthContextType = {
    isAuthenticated,
    isLoading,
    isSigningIn,
    resumeFailed,
    retryResume,
    leaveResume,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}; 
