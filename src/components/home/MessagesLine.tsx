// Home's line for messages waiting: how many, never from whom or what they say.
// Nothing where messages are not shown (the count is then zero).
import React from 'react';
import clsx from 'clsx';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import styles from './ForYou.module.scss';

const MessagesLine: React.FC<{ className?: string }> = ({ className }) => {
  const { tn } = useI18n();
  const { messages, requests } = useUnreadMessages();
  const lines = [
    requests > 0 ? tn('people.home.requests', requests, { one: '{n} message request', other: '{n} message requests' }) : '',
    messages > 0 ? tn('people.home.messages', messages, { one: '{n} new message', other: '{n} new messages' }) : '',
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <ul className={clsx(styles.rows, className)} role="list">
      {lines.map((line) => (
        <li key={line}>
          <Link to="/identity/messages" className={styles.row}>
            <span className={styles.rowTitle}>{line}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
};

export default MessagesLine;
