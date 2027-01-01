import React, { useEffect } from 'react';
import { useAuth } from '../../contexts/useAuth';
import { useT } from '../../i18n';
import { isPilot } from '../../appMode';
import { Button, ErrorState } from '../shared';
import { pilotSignIn } from '../pilot/join/signIn';
import { CONTACT_EMAIL } from './projectLinks';
import SignedOutTop from './SignedOutTop';
import styles from './ResumeFailed.module.scss';

/**
 * This browser keeps a session, and the person's node gave no answer when the app
 * opened, or turned it away because this device's clock is wrong. Not the sign-in page: they have an account and need no passkey, only
 * the node. "Try again" resumes the session; AuthContext also tries once by itself
 * when the browser is online again. In the app's first file (App.tsx), not
 * loaded later: it shows when the connection is bad. Uses no router (the beta has
 * none here).
 */
const ResumeFailed: React.FC = () => {
  const t = useT();
  const { resumeFailed, retryResume, leaveResume } = useAuth();
  // The sign-in page's words for the same three cases (pages/LoginPage.tsx).
  const clock = resumeFailed === 'clock';
  const slowLine = resumeFailed === 'slowLine';
  const title = clock
    ? t('signin.error.clock.title', 'Check the date and time on this device')
    : slowLine
      ? t('signin.error.slowLine.title', 'Your connection is too weak right now')
      : isPilot
        ? pilotSignIn(t).unreachableTitle
        : t('signin.error.unreachable.title', 'We cannot reach the node');

  useEffect(() => {
    document.title = `${title} | Gloki`;
    return () => {
      document.title = 'Gloki';
    };
  }, [title]);

  return (
    <div className={styles.page}>
      <SignedOutTop />
      <main id="main" tabIndex={-1} className={styles.wrap}>
        <h1 className={styles.heading}>{title}</h1>
        <ErrorState
          title={title}
          message={clock
            ? t('signin.error.clock.body', 'They seem to be wrong, so Gloki could not load your account. Set them to automatic in the settings of your device, then reload this page. If they are right, write to {email}.', { email: CONTACT_EMAIL })
            : slowLine
              ? t('signin.error.slowLine.body', 'Your account began to load, then the connection stopped for too long. This happens on a weak or broken connection on your side. Your account is fine. Try again on Wi-Fi or where the signal is better.')
              : t('signin.error.unreachable.body', 'This is on our side or your connection, not something you did. Try again in a few minutes. If it goes on, write to {email}.', { email: CONTACT_EMAIL })}
          onRetry={retryResume}
        />
        <Button variant="ghost" size="sm" onClick={leaveResume} className={styles.other}>
          {t('login.other', 'Sign in another way')}
        </Button>
      </main>
    </div>
  );
};

export default ResumeFailed;
