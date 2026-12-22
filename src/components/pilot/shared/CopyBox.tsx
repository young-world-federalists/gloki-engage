import React, { useRef, useState } from 'react';
import clsx from 'clsx';
import { Copy, Share2 } from 'lucide-react';
import { Banner, Button, useToast } from '../../shared';
import { useT } from '../../../i18n';
import styles from './CopyBox.module.scss';

interface CopyBoxProps {
  text: string;
  /** What the text is, translated; the block's name for a screen reader. */
  label: string;
  /** The title handed to the phone's share sheet. */
  shareTitle?: string;
  /** Copy only: for a text that must not pass through the phone's share sheet. */
  noShare?: boolean;
  className?: string;
}

/** A read-only text to copy or, where the device can, to share. */
const CopyBox: React.FC<CopyBoxProps> = ({ text, label, shareTitle, noShare, className }) => {
  const t = useT();
  const toast = useToast();
  const block = useRef<HTMLDivElement>(null);
  const [refused, setRefused] = useState(false);
  const canShare = !noShare && typeof navigator.share === 'function';

  const selectText = () => {
    if (!block.current) return;
    block.current.focus();
    window.getSelection()?.selectAllChildren(block.current);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setRefused(false);
      toast.show({ message: t('pilot.shared.copy.done', 'Copied'), tone: 'success' });
    } catch {
      setRefused(true);
      selectText();
    }
  };

  const share = async () => {
    try {
      await navigator.share({ text, title: shareTitle });
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof Error && error.name === 'AbortError') return;
      toast.show({ message: t('pilot.shared.copy.shareFailed', 'Sharing did not work. Copy the text instead.'), tone: 'error' });
    }
  };

  return (
    <div className={clsx(styles.box, className)}>
      <div ref={block} className={styles.text} role="group" aria-label={label} tabIndex={0} dir="auto">{text}</div>
      {refused && (
        <Banner tone="warning">
          {t('pilot.shared.copy.refused', 'Your browser did not allow copying. The text is selected, so you can copy it yourself.')}
        </Banner>
      )}
      <div className={styles.actions}>
        <Button variant="secondary" leftIcon={<Copy size={16} />} onClick={() => void copy()}>
          {t('pilot.shared.copy.copy', 'Copy')}
        </Button>
        {canShare && (
          <Button variant="secondary" leftIcon={<Share2 size={16} />} onClick={() => void share()}>
            {t('pilot.shared.copy.share', 'Share')}
          </Button>
        )}
      </div>
    </div>
  );
};

export default CopyBox;
