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
import RequestCard, { type Reported } from './RequestCard';
import ReportSheet from './ReportSheet';
import { usePeerName } from './usePeerName';
import { useHeldHere } from './useHeldHere';
import { conversationPath, SETTINGS_PATH } from './paths';
import styles from './Messages.module.scss';

const MessagesPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { status, requests, conversations, sent, loading, failed, reload, tryAgain } = useMessages();
  const nameOf = usePeerName([...conversations.map((c) => c.peer), ...sent.map((s) => s.to)]);
  // Held here, above the states: the code must stay on screen whatever the status does meanwhile.
  const [pending, setPending] = useState<TurningOn | null>(null);
  // Held here too: "Also block" takes the request away, and the report still has to be sent.
  const [reported, setReported] = useState<Reported | null>(null);
  const held = useHeldHere(status);

  if (pending) return <SaveCode pending={pending} onDone={() => { setPending(null); reload(); }} />;
  // A failed look again keeps what is on screen, with the failure said above it.
  if (status === 'unreachable' || (failed && status !== 'on')) {
    return <ErrorState message={t('people.messages.loadFailed', 'Your messages did not load.')} onRetry={() => tryAgain()} />;
  }
  if (status === 'loading') return <LoadingState />;
  const settings = <Link className={styles.textLink} to={SETTINGS_PATH}>{t('people.messages.settings', 'Message settings')}</Link>;
  if (status !== 'on') {
    return (
      <div className={styles.stack}>
        {status === 'off' && <TurnOnMessages onCode={setPending} />}
        {status === 'needs-code' && <CodeEntry onCode={setPending} onOpened={() => reload()} />}
        {status === 'elsewhere' && <ElsewhereNotice onCode={setPending} onOpened={() => reload()} />}
        {/* The way to remove what this browser still holds. */}
        {held && settings}
      </div>
    );
  }

  const none = requests.length === 0 && conversations.length === 0 && sent.length === 0;

  return (
    <div className={styles.stack}>
      {failed && (
        <ErrorState compact message={t('people.messages.stuck', 'Messages cannot be read right now. Nothing is lost.')} onRetry={() => tryAgain()} />
      )}
      <DeviceNotices onCode={setPending} />
      {requests.length > 0 && (
        <section className={styles.section}>
          <h2>{t('people.messages.requests', 'Requests')}</h2>
          <ul className={styles.list}>
            {requests.map((request) => (
              <li key={`${request.from} ${request.thread}`}>
                <RequestCard request={request} onDone={() => reload()} onReport={setReported} />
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
                  {/* 0: not known, their server did not answer. */}
                  {c.lastAt > 0 && <span className={styles.meta}>{formatDateTime(c.lastAt, locale)}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {sent.length > 0 && (
        <section className={styles.section}>
          <h2>{t('people.messages.sentTitle', 'Waiting for an answer')}</h2>
          <ul className={styles.list}>
            {sent.map((s) => (
              <li key={s.to}>
                <Link className={styles.row} to={conversationPath(s.to)}>
                  <span className={styles.rowName}>{nameOf(s.to)}</span>
                  <span className={styles.meta}>
                    {s.delivered ? formatDateTime(s.at, locale) : t('people.messages.notSentYet', 'Not sent yet.')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {none && loading && <LoadingState />}
      {none && !loading && !failed && (
        <EmptyState
          title={t('people.messages.emptyTitle', 'No messages yet')}
          message={t('people.messages.emptyBody', 'To start, open a person\u2019s page from the member list of a members-only community you share.')}
        />
      )}
      {settings}
      {reported && <ReportSheet {...reported} onClose={() => setReported(null)} onBlocked={() => reload()} />}
    </div>
  );
};

export default MessagesPage;
