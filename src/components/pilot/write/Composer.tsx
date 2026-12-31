import React, { useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { Banner, Button, useToast } from '../../shared';
import { addComment, listComments, rules } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useT } from '../../../i18n';
import { Field, errorCode, errorText, isUnsure } from '../shared';
import { lookAgain } from './lookAgain';
import { useKeptName, useKeptText, useMe } from './writing';
import styles from './write.module.scss';

/** Longest comment; the demo layer refuses a longer one too. */
const COMMENT_LIMIT = 2000;
const EMPTY = { title: '', body: '', base: 0 };

/** A comment whose answer got lost, and the comments there were before it was posted. */
interface Lost {
  body: string;
  before: Set<number>;
}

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
  const me = useMe();
  const lost = useRef<Lost | null>(null);

  /** After an answer that got lost: the comment may stand all the same, and posting again would make a second one. */
  const postedAnyway = async ({ body, before }: Lost): Promise<boolean> => {
    const now = await listComments(address).catch(() => []);
    return now.some((c) => !before.has(c.id) && rules.sameAgent(c.author, me) && c.text === body && c.parentId === parentId && c.about === about);
  };

  const post = async (body: string) => {
    // The same text once more after a lost answer: it may have arrived since, or could not be looked for then.
    const earlier = lost.current?.body === body ? lost.current : null;
    if (earlier && await postedAnyway(earlier)) return;
    // Read before the comment is sent: a slower answer could hold the new comment already.
    const before = earlier?.before ?? await listComments(address).then((all) => new Set(all.map((c) => c.id)), () => null);
    try {
      await addComment(address, { text: body, parentId, about });
    } catch (error) {
      const code = errorCode(error);
      if (code && !['failed', 'unreachable', 'no-answer'].includes(code)) throw error;
      if (!before) throw error;
      const missing = { body, before };
      lost.current = missing;
      if (!(await lookAgain(() => postedAnyway(missing)))) throw error;
    }
  };

  const send = async () => {
    if (!text.body.trim()) { setEmpty(true); return; }
    if (text.body.trim().length > COMMENT_LIMIT) return;
    setSending(true);
    setFailed(undefined);
    try {
      await post(text.body.trim());
      lost.current = null;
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
        <Banner tone="error" title={isUnsure(failed) ? undefined : t('pilot.write.comment.failed', 'Your comment was not posted')}>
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
