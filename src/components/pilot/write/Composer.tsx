import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { Banner, Button, useToast } from '../../shared';
import { addComment } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useT } from '../../../i18n';
import { Field, errorText } from '../shared';
import { useKeptName, useKeptText } from './writing';
import styles from './write.module.scss';

/** Longest comment; the demo layer refuses a longer one too. */
const COMMENT_LIMIT = 2000;
const EMPTY = { title: '', body: '', base: 0 };

interface ComposerProps {
  /** Translated. */
  label: string;
  hint?: string;
  /** The comment it answers. */
  parentId?: number;
  /** The draft it is about. */
  about?: number | null;
  /** The text field's id, for a page that moves focus to it. */
  id?: string;
  /** Called after the comment is saved. */
  onSent: () => void;
  /** Shows "Cancel". */
  onCancel?: () => void;
}

/** A box to write a comment or a reply. What is typed stays on this device until it is sent. */
const Composer: React.FC<ComposerProps> = ({ label, hint, parentId = 0, about = null, id, onSent, onCancel }) => {
  const t = useT();
  const toast = useToast();
  const { ref: address } = useRound();
  const place = parentId ? `reply-${parentId}` : about ? `about-${about}` : 'comment';
  const { text, change, reset } = useKeptText(useKeptName(place), EMPTY);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<unknown>();
  const [empty, setEmpty] = useState(false);

  const send = async () => {
    if (!text.body.trim()) { setEmpty(true); return; }
    if (text.body.trim().length > COMMENT_LIMIT) return;
    setSending(true);
    setFailed(undefined);
    try {
      await addComment(address, { text: text.body, parentId, about });
      reset(EMPTY);
      toast.show({ message: t('pilot.write.comment.sent', 'Your comment is posted'), tone: 'success' });
      onSent();
    } catch (error) {
      console.error('[Pilot] could not save a comment', error);
      setFailed(error);
    } finally {
      setSending(false);
    }
  };

  const long = text.body.trim().length;
  return (
    <form className={styles.composer} onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <Field
        id={id}
        label={label}
        hint={hint}
        value={text.body}
        onChange={(body) => { setEmpty(false); change({ ...EMPTY, body }); }}
        error={empty ? t('pilot.write.comment.empty', 'Write something, then post it.') : null}
        // The counter appears only when it starts to matter.
        limit={long > COMMENT_LIMIT * 0.8 ? COMMENT_LIMIT : undefined}
        count={long}
        multiline
        rows={3}
        disabled={sending}
      />
      {failed !== undefined && (
        <Banner tone="error" title={t('pilot.write.comment.failed', 'Your comment was not posted')}>
          {errorText(t, failed)} {t('pilot.write.keptHere', 'Your text is still here.')}
        </Banner>
      )}
      <div className={styles.actions}>
        <Button type="submit" loading={sending} leftIcon={<Send size={16} />}>
          {sending ? t('pilot.write.comment.sending', 'Posting…') : parentId ? t('pilot.write.comment.reply', 'Post reply') : t('pilot.write.comment.post', 'Post comment')}
        </Button>
        {onCancel && <Button variant="ghost" disabled={sending} onClick={onCancel}>{t('pilot.write.cancel', 'Cancel')}</Button>}
      </div>
    </form>
  );
};

export default Composer;
