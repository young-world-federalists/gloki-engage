import React from 'react';
import { Plus, MoreHorizontal } from 'lucide-react';
import { Button, PeopleCount } from '../shared';
import { useT } from '../../i18n';
import { isPilot } from '../../appMode';
import styles from './CommunityCard.module.scss';

interface CommunityCardProps {
  name: string;
  description?: string;
  mission?: string;
  /** null while the member list is not read. */
  memberCount: number | null;
  /** The member list is on its way. */
  membersLoading?: boolean;
  participation: { code: string; participants: number }[];
  isDemo?: boolean;
  /** Who can read the community, when the page could learn it. Left out, no line shows. */
  access?: 'members' | 'open';
  onStartInitiative: () => void;
  onOpenMenu: () => void;
}

const CommunityCard: React.FC<CommunityCardProps> = ({
  name, description, mission, memberCount, membersLoading, participation,
  isDemo, access, onStartInitiative, onOpenMenu,
}) => {
  const t = useT();
  const blurb = mission || description;
  return (
    <section className={styles.card} aria-label={name}>
      {/* No "Community" label over the name (22 Dec 2026): the name starts the card. */}
      <h2 className={styles.name}>{name}</h2>
      {blurb && <p className={styles.mission}>{blurb}</p>}

      {/* The members, counted as people (one figure each, up to 100), then the same count in words. */}
      <div className={styles.people}>
        {memberCount !== null && <PeopleCount total={memberCount} solid={memberCount} size={10} />}
        <p className={styles.meta}>
          {memberCount !== null ? (
            <span className={styles.metaItem}>
              {memberCount === 1
                ? t('community.members.one', '1 member')
                : t('community.members.many', '{n} members', { n: memberCount })}
            </span>
          ) : membersLoading && (
            <span className={styles.metaItem} role="status">{t('common.loading', 'Loading…')}</span>
          )}
          {participation.length > 0 && (
            <span className={styles.metaItem}>
              {participation.length === 1
                ? t('community.countries.one', '1 country')
                : t('community.countries', '{n} countries', { n: participation.length })}
            </span>
          )}
          {access && (
            <span className={styles.metaItem}>
              {access === 'members'
                ? t('community.card.accessMembers', 'Members only')
                : t('community.card.accessOpen', 'Anyone with a link can read')}
            </span>
          )}
          {isDemo && <span className={styles.demoPill}>{t('community.demo', 'Demo')}</span>}
        </p>
      </div>

      <div className={styles.actions}>
        <Button variant="primary" leftIcon={<Plus size={18} />} onClick={onStartInitiative} className={styles.startBtn}>
          {isPilot ? t('pilot.home.start.go', 'Start a round') : t('initiative.start', 'Start an issue')}
        </Button>
        <div className={styles.optionsWrap}>
          <Button
            variant="secondary"
            leftIcon={<MoreHorizontal size={20} />}
            onClick={onOpenMenu}
            aria-haspopup="dialog"
            aria-label={t('community.menuButton', 'Community options')}
            className={styles.optionsBtn}
          />
          <span className={styles.optionsCaption} aria-hidden="true">
            {t('community.menuCaption', 'Options')}
          </span>
        </div>
      </div>
    </section>
  );
};

export default CommunityCard;
