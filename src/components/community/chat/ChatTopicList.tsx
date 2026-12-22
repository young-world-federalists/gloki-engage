import React, { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, AlertTriangle } from 'lucide-react';
import { useAppSelector } from '../../../store/hooks';
import CountryBadge from '../../collaboration/flows/shared/CountryBadge';
import { useFlowContract } from '../../collaboration/flows/shared/useFlowContract';
const chatContractCode = '';import { getTopics, createTopic } from './chatApi';
import type { ChatTopic } from './chatApi';
import { useI18n } from '../../../i18n';
import { useFailure } from '../../../hooks/useFailure';
import { Button, EmptyState } from '../../shared';
import { formatTimeAgo } from '../../../utils/formatTimeAgo';
import { displayNameFor } from '../../../utils/displayName';
import styles from './ChatTopicList.module.scss';
import { useLoadWhenReady } from '../../../hooks/useLoadWhenReady';

interface ChatTopicListProps {
  communityId: string;
}

const POLL_INTERVAL_MS = 10_000;

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

const ChatTopicList: React.FC<ChatTopicListProps> = ({ communityId }) => {
  const { t, locale } = useI18n();
  const fail = useFailure();
  const navigate = useNavigate();
  const serverUrl = useAppSelector((state) => state.user.serverUrl);
  const publicKey = useAppSelector((state) => state.user.publicKey);
  const profiles = useAppSelector((state) => state.communities.profiles);

  const instanceId = `chat_${communityId}`;
  const { contractId, isReady, isDeploying, hasError, errorMessage, statusMessage, retry } =
    useFlowContract(
      instanceId,
      'chat',
      'chat_contract.py',
      chatContractCode,
      communityId,
      'chatContractId',
    );

  const [topics, setTopics] = useState<ChatTopic[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    if (!serverUrl || !publicKey || !contractId) return;
    try {
      const list = await getTopics(serverUrl, publicKey, contractId);
      setTopics(list);
    } catch (err) {
      console.error('[ChatTopicList] Failed to fetch topics:', err);
    }
  }, [serverUrl, publicKey, contractId]);

  useLoadWhenReady(refresh, isReady, POLL_INTERVAL_MS);

  const handleCreate = async () => {
    const trimmed = newTitle.trim();
    if (!trimmed || !publicKey || !serverUrl || !contractId || creating) return;
    setCreating(true);
    try {
      await createTopic(serverUrl, publicKey, contractId, trimmed);
      setNewTitle('');
      await refresh();
    } catch (err) {
      // The title stays in the box, so pressing the button again is the retry.
      fail('ChatTopicList', err, 'mechanisms.approval.failed', 'We could not confirm that this was saved. {detail}');
    } finally {
      setCreating(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCreate();
    }
  };

  if (hasError) {
    return (
      <div className={styles.container}>
        <EmptyState
          icon={<AlertTriangle size={48} aria-hidden />}
          title={errorMessage || t('common.errorTitle', 'Something went wrong')}
          message={t('chat.onChainCaveat', "Chat did not open. Communities created before 22 April 2026 do not have chat.")}
          action={<Button variant="secondary" size="md" onClick={retry}>{t('common.retry', 'Try again')}</Button>}
        />
      </div>
    );
  }

  if (!isReady) {
    // Loading stays bespoke — EmptyState requires a title and reads as "no data".
    return (
      <div className={styles.container}>
        <div className={styles.loadingState}>
          <MessageSquare size={36} aria-hidden />
          <p>{statusMessage || (isDeploying ? t('chat.settingUp', 'Setting up chat…') : t('common.loading', 'Loading…'))}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      {/* The section title + intro render in the AppHeader title block (S23). */}

      {/* New topic input */}
      <div className={styles.inputBar}>
        <input
          className={styles.titleInput}
          type="text"
          placeholder={t('chat.newTopicPlaceholder', 'Start a new topic…')}
          value={newTitle}
          onChange={e => setNewTitle(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={creating}
        />
        <Button
          variant="primary"
          size="md"
          onClick={handleCreate}
          disabled={!newTitle.trim() || !publicKey || creating}
        >
          {creating ? t('chat.creating', 'Creating…') : t('chat.newTopic', 'Add topic')}
        </Button>
      </div>

      {/* Topic list */}
      {topics.length === 0 ? (
        <EmptyState icon={<MessageSquare size={48} aria-hidden />} title={t('chat.noTopics', 'No topics yet. Start the first one above.')} />
      ) : (
        <div className={styles.topicList}>
          {topics.map(topic => {
            const profile = profiles?.[topic.author];
            const displayName = displayNameFor(profile, topic.author);
            const countryCode = profile?.country;

            return (
              <button
                key={topic.id}
                className={styles.topicCard}
                onClick={() => navigate(`/community/${communityId}/chat/${topic.id}`)}
              >
                <div className={styles.topicTitle}>{topic.title}</div>
                <div className={styles.topicMeta}>
                  <span className={styles.author}>
                    {displayName}
                    <CountryBadge countryCode={countryCode} />
                  </span>
                  <span className={styles.metaDivider}>·</span>
                  <span className={styles.msgCount}>
                    <MessageSquare size={12} />
                    {topic.messageCount}
                  </span>
                  <span className={styles.metaDivider}>·</span>
                  <span className={styles.timeAgo}>
                    {formatTimeAgo(t, topic.lastActivity, { maxDays: 7 }) ||
                      new Date(topic.lastActivity).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ChatTopicList;
