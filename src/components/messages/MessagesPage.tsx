import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingState } from '../shared';
import { useI18n } from '../../i18n';
import { useMessages } from '../../hooks/useMessages';
import { formatDateTime } from '../../utils/formatDateTime';
import TurnOnMessages from './TurnOnMessages';
import CodeEntry from './CodeEntry';
import SaveCode from './SaveCode';
import DeviceNotices, { ElsewhereNotice } from './DeviceNotices';
import type { TurningOn } from '../../services/messages';
import RequestCard from './RequestCard';
import { usePeerName } from './usePeerName';
import { conversationPath, SETTINGS_PATH } from './paths';
import styles from './Messages.module.scss';

const MessagesPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { status, requests, conversations, loading, failed, reload } = useMessages();
  const nameOf = usePeerName(conversations.map((c) => c.peer));
  // Held here, above the states: the code must stay on screen whatever the status does meanwhile.
  const [pending, setPending] = useState<TurningOn | null>(null);

  if (pending) return <SaveCode pending={pending} onDone={() => { setPending(null); reload(); }} />;
  if (failed || status === 'unreachable') {
    return <ErrorState message={t('people.messages.loadFailed', 'Your messages did not load.')} onRetry={() => reload()} />;
  }
  if (status === 'loading') return <LoadingState />;
  if (status === 'off') return <TurnOnMessages onCode={setPending} />;
  if (status === 'needs-code') return <CodeEntry onCode={setPending} onOpened={() => reload()} />;

  if (status === 'elsewhere') return <ElsewhereNotice onCode={setPending} onOpened={() => reload()} />;

  const none = requests.length === 0 && conversations.length === 0;

  return (
    <div className={styles.stack}>
      <DeviceNotices onCode={setPending} />
      {requests.length > 0 && (
        <section className={styles.section}>
          <h2>{t('people.messages.requests', 'Requests')}</h2>
          <ul className={styles.list}>
            {requests.map((request) => (
              <li key={`${request.from} ${request.thread}`}>
                <RequestCard request={request} onDone={() => reload()} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {conversations.length > 0 && (
        <section className={styles.section}>
          <h2>{t('people.messages.conversations', 'Conversations')}</h2>
          <ul className={styles.list}>
            {conversations.map((c) => (
              <li key={c.thread}>
                <Link className={styles.row} to={conversationPath(c.peer)}>
                  <span className={styles.rowName}>{nameOf(c.peer)}</span>
                  {c.unread > 0 && (
                    <>
                      <span className={styles.dot} aria-hidden />
                      <span className={styles.hidden}>{t('people.messages.new', 'New message')}</span>
                    </>
                  )}
                  {c.blocked && <span className={styles.meta}>{t('people.messages.blockedRow', 'Blocked')}</span>}
                  <span className={styles.meta}>{formatDateTime(c.lastAt, locale)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {none && loading && <LoadingState />}
      {none && !loading && (
        <EmptyState
          title={t('people.messages.emptyTitle', 'No messages yet')}
          message={t('people.messages.emptyBody', 'To start, open a person\u2019s page from the member list of a members-only community you share.')}
        />
      )}
      <Link className={styles.textLink} to={SETTINGS_PATH}>{t('people.messages.settings', 'Message settings')}</Link>
    </div>
  );
};

export default MessagesPage;
