import React, { useState } from 'react';
import { Share2, Printer } from 'lucide-react';
import { Button } from '../shared';
import { useI18n } from '../../i18n';
import { mandateLink } from '../../hooks/useMandate';
import styles from './MandateCard.module.scss';

interface MandateCardProps {
  /** The issue's title, for the share sheet. */
  title: string;
  /** Route ids: the shared link names the community and the issue only. */
  communityId: string;
  mandateId: string;
}

/**
 * Sharing and printing the mandate: a row under the record's first lines, on screen only.
 * It used to be a summary card with its own title and rows; the document now carries those,
 * once, in its own order (W1-G).
 */
const MandateCard: React.FC<MandateCardProps> = ({ title, communityId, mandateId }) => {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const share = async () => {
    // Never the key that rides in an issue page's path (S11 P2).
    const url = mandateLink(communityId, mandateId);
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title, url });
      } catch {
        /* the share sheet was closed */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked (insecure context) */
    }
  };

  return (
    <div className={styles.actions}>
      <Button variant="secondary" size="md" leftIcon={<Share2 size={16} aria-hidden />} onClick={share}>
        {copied ? t('mandate.copied', 'Copied') : t('mandate.card.share', 'Share')}
      </Button>
      <Button variant="ghost" size="md" leftIcon={<Printer size={16} aria-hidden />} onClick={() => window.print()}>
        {t('mandate.print', 'Print or save as PDF')}
      </Button>
      <span className={styles.srStatus} role="status" aria-live="polite">
        {copied ? t('mandate.card.copiedStatus', 'Link copied to clipboard') : ''}
      </span>
    </div>
  );
};

export default MandateCard;
