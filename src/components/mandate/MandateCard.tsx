import React, { useState } from 'react';
import { Share2, Printer } from 'lucide-react';
import { Button } from '../shared';
import { useI18n } from '../../i18n';
import { mandateLink } from '../../hooks/useMandate';
import { shareMessage } from '../../services/pathway/messages';
import type { MandateRecord } from '../../services/pathway/mandateRecord';
import { isDemoDataMode } from '../../services/dataMode';
import { shareOrCopy } from '../../utils/shareText';
import styles from './MandateCard.module.scss';

interface MandateCardProps {
  /** The issue's title. A members-only community's message leaves it out. */
  title: string;
  /** How the vote ended, for the message. */
  record: MandateRecord;
  /** The community's name. */
  community: string;
  /** null: not known yet, and then the message is a members-only one. */
  membersOnly: boolean | null;
  /** Route ids: the shared link holds the community's and the issue's only. */
  communityId: string;
  mandateId: string;
}

/**
 * Sharing and printing the mandate: a row under the record's first lines, on screen only.
 * It used to be a summary card with its own title and rows; the document now carries those,
 * once, in its own order (W1-G).
 */
const MandateCard: React.FC<MandateCardProps> = ({ title, record, community, membersOnly, communityId, mandateId }) => {
  const { t, tn } = useI18n();
  const [copied, setCopied] = useState(false);

  const share = async () => {
    // Never the key that rides in an issue page's path (S11 P2).
    const link = mandateLink(communityId, mandateId, isDemoDataMode());
    const message = shareMessage({
      kind: 'result',
      title,
      community,
      membersOnly: membersOnly !== false,
      link,
      outcome: record.outcome,
      winner: record.winner?.text ?? '',
      voted: record.voters,
      of: record.eligible,
      secret: record.secret,
      counted: record.counted !== null && record.counted < record.ballots ? { n: record.counted, of: record.ballots } : null,
    }, { t, tn });
    if (message && (await shareOrCopy(message)) === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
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
        {copied ? t('council.d.result.copied', 'The message with the link is copied.') : ''}
      </span>
    </div>
  );
};

export default MandateCard;
