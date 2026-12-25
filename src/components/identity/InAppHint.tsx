import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import { Banner, Button } from '../shared';
import { useT } from '../../i18n';
import { inAppBrowser } from '../../services/pilot';
import { appName } from '../../utils/inAppName';
import styles from './InAppHint.module.scss';

/**
 * On the sign-in page only: this page is open inside a chat app's own browser,
 * where passkeys often fail. A hint, never a gate (the guess can be wrong), so
 * the buttons under it stay as they are. "Copy link" copies the whole address,
 * an invitation's key after the "#" included: to the clipboard and nowhere else.
 */
const InAppHint: React.FC = () => {
  const t = useT();
  const [kind] = useState(() => inAppBrowser(navigator.userAgent, window.matchMedia('(display-mode: standalone)').matches));
  const [copy, setCopy] = useState<'copied' | 'refused' | null>(null);
  if (kind === null) return null;
  const app = appName(kind);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopy('copied');
    } catch {
      setCopy('refused');
    }
  };

  return (
    <Banner
      tone="warning"
      action={
        <Button variant="secondary" leftIcon={<Copy size={16} aria-hidden />} onClick={() => void copyLink()}>
          {t('council.c.inApp.copy', 'Copy link')}
        </Button>
      }
    >
      <p className={styles.text}>
        {app
          ? t('council.c.inApp.named', 'This page opened inside {app}. Passkeys often fail here. Copy the link and open it in Chrome or Safari.', { app })
          : t('council.c.inApp.other', 'This page opened inside another app. Passkeys often fail here. Copy the link and open it in Chrome or Safari.')}
      </p>
      {copy === 'copied' && (
        <p className={styles.text}>{t('council.c.inApp.copied', 'Copied. Now open Chrome or Safari and paste it.')}</p>
      )}
      {copy === 'refused' && (
        <>
          <p className={styles.text}>{t('council.c.inApp.refused', 'This app did not let us copy it. Select the link and copy it yourself.')}</p>
          <span className={styles.link} dir="ltr">{window.location.href}</span>
        </>
      )}
    </Banner>
  );
};

export default InAppHint;
