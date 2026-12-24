import React, { useEffect, useRef } from 'react';
import { useT } from '../../i18n';
import Button from './Button';
import Modal from './Modal';

export interface DiscardDraftDialogProps {
  open: boolean;
  /** Back to the form, text kept: the default, also Escape, the close button and the backdrop. */
  onKeep: () => void;
  /** Forget the text and close the form. */
  onDiscard: () => void;
}

/**
 * "Discard what you wrote?" when a form that holds text is closed (useDraft's
 * `requestClose`). "Keep writing" has the focus and is what every other way
 * out of the dialog does: nothing but "Discard" loses the text.
 */
const DiscardDraftDialog: React.FC<DiscardDraftDialogProps> = ({ open, onKeep, onDiscard }) => {
  const t = useT();
  const keep = useRef<HTMLButtonElement>(null);
  // After the dialog has taken the focus (Modal), give it to "Keep writing".
  useEffect(() => {
    if (open) keep.current?.focus();
  }, [open]);

  return (
    <Modal
      isOpen={open}
      onClose={onKeep}
      size="sm"
      title={t('pathway.live.discardTitle', 'Discard what you wrote?')}
      closeLabel={t('pathway.live.keepWriting', 'Keep writing')}
      footer={
        <>
          <Button variant="secondary" onClick={onDiscard}>
            {t('pathway.live.discard', 'Discard')}
          </Button>
          <Button ref={keep} onClick={onKeep}>
            {t('pathway.live.keepWriting', 'Keep writing')}
          </Button>
        </>
      }
    >
      {null}
    </Modal>
  );
};

export default DiscardDraftDialog;
