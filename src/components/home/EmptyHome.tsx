import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Megaphone } from 'lucide-react';
import { Button, EmptyState } from '../shared';
import { useAppSelector } from '../../store/hooks';
import { communitiesForMode } from '../../services/dataMode';
import { isBeta } from '../../appMode';
import { useT } from '../../i18n';
import styles from './EmptyHome.module.scss';

/**
 * The home page of a person with nothing to show. Without a community it says
 * how one gets into one, and offers the two ways. Someone who is in a community
 * (a hidden one too) that has no issue yet keeps the older words: "No community
 * yet" would not be true for them.
 */
const EmptyHome: React.FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  const navigate = useNavigate();
  const contracts = useAppSelector((s) => s.user.contracts);
  const icon = <Megaphone size={32} aria-hidden />;

  if (communitiesForMode(contracts).length > 0) {
    return (
      <EmptyState
        className={className}
        icon={icon}
        title={t('home.empty.title', 'Nothing here yet')}
        message={t('home.empty.body', 'Join or create a community. Its problems, solutions and votes will show here.')}
      />
    );
  }

  return (
    <EmptyState
      className={className}
      icon={icon}
      title={t('council.c.home.title', 'No community yet')}
      message={t('council.c.home.body', 'You join a community through an invitation from a member. Open the link you were sent, or start a community for your group.')}
      // The beta has neither page (App.tsx BetaGate, IdentityView).
      action={isBeta ? undefined : (
        <div className={styles.actions}>
          <Button onClick={() => navigate('/identity/join')}>{t('council.c.home.open', 'Open an invitation')}</Button>
          <Button variant="secondary" onClick={() => navigate('/create-community')}>{t('council.c.home.start', 'Start a community')}</Button>
        </div>
      )}
    />
  );
};

export default EmptyHome;
