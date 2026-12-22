import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Reply } from 'lucide-react';
import { Button, Card } from '../../shared';
import { paths, rules, type Draft, type RoundComment } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useI18n } from '../../../i18n';
import { whenText } from '../shared';
import Composer from './Composer';
import Signer from './Signer';
import type { Thread } from './writing';
import styles from './write.module.scss';

interface ThreadsProps {
  threads: Thread[];
  /** Every draft of the round, to name the ones that comments are about. */
  drafts: Draft[];
  /** The draft whose page this is: its comments then only name an earlier version. */
  on?: Draft;
  /** Whether replies are taken. */
  open: boolean;
  /** Called after a reply is saved. */
  onSent: () => void;
}

/** Threads one level deep, in the order given. */
const Threads: React.FC<ThreadsProps> = ({ threads, ...rest }) => (
  <ul className={styles.list}>
    {threads.map((thread) => <OneThread key={thread.start.id} thread={thread} {...rest} />)}
  </ul>
);

const OneThread: React.FC<Omit<ThreadsProps, 'threads'> & { thread: Thread }> = ({ thread: { start, replies }, drafts, on, open, onSent }) => {
  const { t } = useI18n();
  const [replying, setReplying] = useState(false);
  const field = useId();
  const button = useRef<HTMLButtonElement>(null);
  const wasReplying = useRef(false);

  // Into the box when it opens, back to the button when it closes.
  useEffect(() => {
    if (replying) document.getElementById(field)?.focus();
    else if (wasReplying.current) button.current?.focus();
    wasReplying.current = replying;
  }, [replying, field]);

  return (
    <Card as="li" className={styles.thread}>
      <Comment comment={start} about={<About comment={start} drafts={drafts} on={on} />} />
      {replies.length > 0 && (
        <ul className={styles.replies}>
          {replies.map((reply) => <li key={reply.id}><Comment comment={reply} /></li>)}
        </ul>
      )}
      {open && (replying ? (
        <Composer
          id={field}
          label={start.authorName
            ? t('pilot.write.comment.replyTo', 'Your reply to {name}', { name: start.authorName })
            : t('pilot.write.comment.replyLabel', 'Your reply')}
          parentId={start.id}
          about={start.about}
          onSent={() => { setReplying(false); onSent(); }}
          onCancel={() => setReplying(false)}
        />
      ) : (
        <Button ref={button} variant="ghost" className={styles.replyButton} leftIcon={<Reply size={16} />} onClick={() => setReplying(true)}>
          {t('pilot.write.comment.replyButton', 'Reply')}
        </Button>
      ))}
    </Card>
  );
};

const Comment: React.FC<{ comment: RoundComment; about?: React.ReactNode }> = ({ comment, about }) => {
  const { locale } = useI18n();
  return (
    <article className={styles.comment}>
      <p className={styles.commentHead}>
        <span className={styles.strong}><Signer agent={comment.author} name={comment.authorName} country={comment.country} size="sm" /></span>
        <time className={styles.when} dateTime={new Date(comment.at).toISOString()}>{whenText(comment.at, locale)}</time>
      </p>
      {about}
      <p className={styles.words} dir="auto">{comment.text}</p>
    </article>
  );
};

/** Which draft a thread is about, as a link to its current version. */
const About: React.FC<{ comment: RoundComment; drafts: Draft[]; on?: Draft }> = ({ comment, drafts, on }) => {
  const { t } = useI18n();
  const { ref: address } = useRound();
  const draft = drafts.find((d) => d.id === comment.about);
  if (!draft) return null;
  if (on) {
    if (draft.id === on.id) return null;
    return <p className={styles.when}>{t('pilot.write.comment.onVersion', 'About version {n}', { n: draft.revision })}</p>;
  }
  const current = rules.currentDrafts(drafts).find((d) => d.rootId === draft.rootId) ?? draft;
  return (
    <p className={styles.about}>
      <Link className={styles.link} to={paths.roundPath(address, `draft/${current.id}`)}>
        <span>{t('pilot.write.comment.about', 'About the draft:')} <bdi>{draft.title}</bdi></span>
      </Link>
    </p>
  );
};

export default Threads;
