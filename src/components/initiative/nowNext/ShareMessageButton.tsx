// A message a member sends from their own phone (PLAN.md 5.5.5): the phone's
// share sheet where there is one, else a WhatsApp link and "Copy the message".
// Gloki sends no message itself. The words come from services/pathway/messages
// (shareMessage, shareNotes); this file only shows and sends them.
import { useState } from 'react';
import { useI18n } from '../../../i18n';
import { pageStatus } from '../../../services/liveSync';
import { shareNotes } from '../../../services/pathway/messages';
import type { ShareMessageButtonProps } from '../../../types/pathway';
import { Button, Modal } from '../../shared';
import { shareLabel, useShareMessage, type ShareDetails } from './share';
import styles from './nowNext.module.scss';

export interface ShareMessageButtonFullProps extends ShareMessageButtonProps, ShareDetails {
  /** The button's words; each kind has its own by default. */
  label?: string;
  /**
   * 'text': a 44 px text button; 'inline': the same, in the flow of a sentence (the box's
   * "Remind", after its status line); 'button': a secondary button.
   */
  look?: 'text' | 'inline' | 'button';
}

interface ShareActionsProps {
  message: string;
  membersOnly: boolean;
  /** Offer the phone's own share sheet first, where there is one. */
  withShare?: boolean;
}

/** "Send on WhatsApp", "Copy the message" (and the phone's share sheet), then the notes. */
export function ShareActions({ message, membersOnly, withShare = true }: ShareActionsProps) {
  const { t, tn } = useI18n();
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  const canShare = withShare && typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied('yes');
      pageStatus.say(t('pathway.nowNext.copied', 'Copied.'));
    } catch {
      setCopied('failed');
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text: message });
    } catch {
      // Closed without sending, or refused: the other two ways stay.
    }
  };

  return (
    <div className={styles.shareButtons}>
      {canShare && (
        <Button type="button" variant="primary" size="lg" fullWidth onClick={() => void share()}>
          {t('pathway.nowNext.share', 'Share')}
        </Button>
      )}
      <a
        className={styles.linkButton}
        href={`https://wa.me/?text=${encodeURIComponent(message)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t('pathway.nowNext.whatsApp', 'Send on WhatsApp')}
      </a>
      <Button type="button" variant="secondary" size="lg" fullWidth onClick={() => void copy()}>
        {copied === 'yes' ? t('pathway.nowNext.copied', 'Copied.') : t('pathway.nowNext.copy', 'Copy the message')}
      </Button>
      {copied === 'failed' && (
        <p className={styles.errorNote} role="alert">
          {t('pathway.nowNext.copyFailed', 'This browser did not copy it. Select the message and copy it yourself.')}
        </p>
      )}
      {shareNotes(membersOnly, { t, tn }).map((note) => (
        <p key={note} className={styles.sheetNote}>{note}</p>
      ))}
    </div>
  );
}

export interface ShareSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  message: string;
  membersOnly: boolean;
}

/** The message to send and the ways to send it, in a small sheet. */
export function ShareSheet({ open, onClose, title, message, membersOnly }: ShareSheetProps) {
  const { t } = useI18n();
  return (
    <Modal isOpen={open} onClose={onClose} title={title} size="sm" closeLabel={t('common.close', 'Close')}>
      <div className={styles.sheet}>
        <p className={styles.message}>{message}</p>
        <ShareActions message={message} membersOnly={membersOnly} />
      </div>
    </Modal>
  );
}

/**
 * A button that opens the message to send, with the ways to send it. Shows
 * nothing when its kind has no message at this step. After the sheet closes,
 * focus returns to the button.
 */
export default function ShareMessageButton(props: ShareMessageButtonFullProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { message, membersOnly } = useShareMessage(props);
  if (!message) return null;
  const label = props.label ?? shareLabel(props, t);

  return (
    <>
      {props.look === 'button' ? (
        <Button type="button" variant="secondary" fullWidth onClick={() => setOpen(true)}>
          {label}
        </Button>
      ) : (
        <button type="button" className={props.look === 'inline' ? styles.inlineButton : styles.textButton} onClick={() => setOpen(true)}>
          {label}
        </button>
      )}
      <ShareSheet open={open} onClose={() => setOpen(false)} title={label} message={message} membersOnly={membersOnly} />
    </>
  );
}
