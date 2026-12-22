import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, MessageCircle } from 'lucide-react';
import { EmptyState } from '../../shared';
import { listComments, listDrafts, paths } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useT } from '../../../i18n';
import { LoadState, Section } from '../shared';
import Closed from './Closed';
import Composer from './Composer';
import Threads from './Threads';
import { threadsOf, useRoundList, useStartAtTop, useWritingOpen } from './writing';
import styles from './write.module.scss';

/** The round's one discussion, the thread with the newest comment at the top. */
const Discussion: React.FC = () => {
  const t = useT();
  const { ref: address } = useRound();
  const open = useWritingOpen();
  const comments = useRoundList(listComments);
  // Only to name the drafts that comments are about; the discussion shows without them.
  const drafts = useRoundList(listDrafts);
  useStartAtTop();

  return (
    <>
      <Link className={styles.back} to={paths.roundPath(address, 'write')}>
        <ArrowLeft size={18} aria-hidden />{t('pilot.write.allDrafts', 'All drafts')}
      </Link>
      <Section title={t('pilot.write.talk.title', 'Discussion')}>
        {open ? (
          <Composer
            label={t('pilot.write.talk.label', 'Your comment')}
            hint={t('pilot.write.talk.hint', 'Every member of the round can read it. To comment on one draft, open that draft.')}
            onSent={comments.reload}
          />
        ) : (
          <Closed>{t('pilot.write.talk.closed', 'You can read the discussion, and no new comments are taken.')}</Closed>
        )}
        <LoadState state={comments} message={t('pilot.write.talk.loading', 'Loading the discussion…')}>
          {(all) => (all.length === 0 ? (
            <EmptyState
              compact
              icon={<MessageCircle size={48} aria-hidden />}
              title={t('pilot.write.talk.zero', 'No comments yet')}
              message={open
                ? t('pilot.write.talk.empty', 'Say hello, or ask what others would like to see in the resolution.')
                : t('pilot.write.talk.emptyClosed', 'Nobody wrote here before writing closed.')}
            />
          ) : (
            <>
              <p className={styles.meta}>{t('pilot.write.talk.order', 'The newest activity is at the top.')}</p>
              <Threads threads={threadsOf(all)} drafts={drafts.data ?? []} open={open} onSent={comments.reload} />
            </>
          ))}
        </LoadState>
      </Section>
    </>
  );
};

export default Discussion;
