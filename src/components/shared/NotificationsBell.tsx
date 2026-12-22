import React from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { useAppSelector } from '../../store/hooks';
import { buildNotificationsScope } from '../../store/slices/notificationsSlice';
import { useT } from '../../i18n';
import { useDemoMode } from '../../hooks/useDemoMode';
import styles from './NotificationsBell.module.scss';

const NotificationsBell: React.FC = () => {
  const t = useT();
  // The notifications page exists only as a demo (IdentityView: DemoOnlyPage).
  // Outside demo mode the bell would lead to "Not yet implemented", so it is not offered.
  const isDemo = useDemoMode();
  const publicKey = useAppSelector((state) => state.user.publicKey);
  const unreadCount = useAppSelector((state) => {
    const { publicKey: ownerKey, serverUrl } = state.user;
    if (!ownerKey || !serverUrl) return 0;
    const activeScope = buildNotificationsScope(serverUrl, ownerKey);
    if (state.notifications.storageScope !== activeScope) return 0;
    return state.notifications.items.filter((notification) => !notification.read).length;
  });

  if (!publicKey || !isDemo) return null;

  const label = unreadCount > 0
    ? t('notifications.bellUnread', 'Notifications, {count} unread', { count: unreadCount })
    : t('notifications.title', 'Notifications');

  return (
    <Link className={styles.bellBtn} to="/identity/notifications" aria-label={label}>
      <Bell size={18} aria-hidden />
      {unreadCount > 0 && (
        <span className={styles.badge} aria-hidden>
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </Link>
  );
};

export default NotificationsBell;
