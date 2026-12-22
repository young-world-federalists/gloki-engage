import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, UserCheck, Mail, Video } from 'lucide-react';
import { Card, Button } from '../../shared';
import { useT } from '../../../i18n';
import { isBeta } from '../../../appMode';
import { useDemoMode } from '../../../hooks/useDemoMode';
import styles from './PathwayCards.module.scss';

interface Pathway {
  key: string;
  icon: React.ReactNode;
  title: string;
  body: string;
  cta: string;
  to: string;
  /** The call card's F10 bandwidth line — see below. Absent on the others. */
  extra?: React.ReactNode;
}

/**
 * The ways to collect approvals (spec §3.3, E3), for the demo walk-through.
 * Three of the four (invitation, call, daily session) exist only as demo pages,
 * so the cards render in demo mode only: a real page never offers a route that
 * ends on "Not yet implemented". On real pages the hub's how-to card
 * (HowToGetVouched) is the one way in. Non-video pathways stay first (F10).
 */
const PathwayCards: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const isDemo = useDemoMode();
  const pathways: Pathway[] = [
    {
      key: 'request',
      icon: <UserCheck size={24} aria-hidden />,
      title: isBeta ? t('beta.verification.request.title', 'Ask someone who knows you') : t('verification.pathway.request.title', 'Ask a member'),
      body: isBeta
        ? t('beta.verification.request.body', 'Ask someone who is verified and knows you for their link. Then ask them to vouch. The aim is four people.')
        : t('verification.pathway.request.body', 'Ask verified members who know you for their link, then ask them to vouch.'),
      cta: isBeta ? t('beta.verification.request.cta', 'Ask someone') : t('verification.pathway.request.cta', 'Ask a member'),
      to: '/identity/verification/request',
    },
    {
      key: 'invite',
      icon: <Mail size={24} aria-hidden />,
      title: t('verification.pathway.invite.title', 'Invitations'),
      body: t('verification.pathway.invite.body', 'A verified person can invite you. Once you are verified, you can invite people you know.'),
      cta: t('verification.pathway.invite.cta', 'Invitations'),
      to: '/identity/verification/invite',
    },
    {
      key: 'call',
      icon: <Video size={24} aria-hidden />,
      title: t('verification.pathway.call.title', 'Video call'),
      body: t('verification.pathway.call.body', 'Get verified live by video with members who join your call.'),
      cta: t('verification.pathway.call.cta', 'Start a call'),
      to: '/identity/verification/call',
      // F10's line, VERBATIM — the same two keys Task 5 put on the call's own
      // `select` step, not a second copy of the sentence under a new key.
      extra: (
        <p className={styles.body}>
          {t('verification.call.bandwidth', 'Uses your camera and mobile data.')}{' '}
          <Link to="/identity/verification/request" className={styles.link}>
            {t('verification.call.bandwidthLink', 'No camera? Ask a member to vouch for you instead.')}
          </Link>
        </p>
      ),
    },
    {
      key: 'daily',
      icon: <CalendarClock size={24} aria-hidden />,
      title: t('verification.pathway.daily.title', 'Daily verification'),
      body: t('verification.pathway.daily.body', 'Join the daily group call. Verified volunteers can vouch for you there.'),
      cta: t('verification.pathway.daily.cta', 'View daily session'),
      to: '/identity/verification/daily',
      // Beta: the camera/data line is said once, on the call card.
      extra: isBeta ? undefined : (
        <p className={styles.body}>
          {t('verification.call.bandwidth', 'Uses your camera and mobile data.')}{' '}
          <Link to="/identity/verification/request" className={styles.link}>
            {t('verification.call.bandwidthLink', 'No camera? Ask a member to vouch for you instead.')}
          </Link>
        </p>
      ),
    },
  ];
  if (!isDemo) return null;
  return (
    <ul className={styles.grid}>
      {pathways.map((p, i) => (
        <Card as="li" key={p.key} className={styles.card}>
          {/* The icon sits beside the title, in its line, not stacked above it. */}
          <div className={styles.head}>
            <span className={styles.icon}>{p.icon}</span>
            <h3 className={styles.title}>{p.title}</h3>
          </div>
          <p className={styles.body}>{p.body}</p>
          {p.extra}
          <Button size="md" variant={i === 0 && isBeta ? 'primary' : 'secondary'} fullWidth onClick={() => navigate(p.to)}>
            {p.cta}
          </Button>
        </Card>
      ))}
    </ul>
  );
};

export default PathwayCards;
