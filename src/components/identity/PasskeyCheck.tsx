import React, { useEffect, useState } from 'react';
import { Banner } from '../shared';
import { useT } from '../../i18n';
import { currentPlace } from '../../utils/homeScreen';

/**
 * On a phone or tablet, before signing in: can this device make a passkey? A phone answers no
 * when it has no screen lock (a PIN, fingerprint or face), and the node's page would then fail
 * after the person had already gone there. Asked of the browser on this device only; nothing is
 * sent. Not asked on a computer, which can still make a passkey with a phone nearby.
 * Nor inside a chat app's own browser, which may answer no on a phone that can: InAppHint speaks there.
 * A hint, never a gate: an unknown answer shows nothing.
 */
const PasskeyCheck: React.FC = () => {
  const t = useT();
  // No passkeys at all in this browser: known at once. Otherwise the device is asked.
  const [ready, setReady] = useState<boolean | null>(() => (window.PublicKeyCredential ? null : false));
  useEffect(() => {
    let live = true;
    const credential = window.PublicKeyCredential;
    if (!credential) return;
    credential
      .isUserVerifyingPlatformAuthenticatorAvailable()
      .then((yes) => live && setReady(yes))
      .catch(() => live && setReady(null));
    return () => {
      live = false;
    };
  }, []);
  if (ready !== false || currentPlace().kind === 'other') return null;
  return (
    <Banner tone="warning" title={t('council.i.noPasskey.title', 'This device cannot make a passkey yet')}>
      {t('council.i.noPasskey.body', 'Turn on a screen lock (a PIN, fingerprint or face) in its settings, then come back. Or use another phone.')}
    </Banner>
  );
};

export default PasskeyCheck;
