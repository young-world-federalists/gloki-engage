import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { MailOpen } from 'lucide-react';
import AppHeader from '../../components/AppHeader';
import { Button, Card, EmptyState } from '../../components/shared';
import { useT } from '../../i18n';
import { invite as invites, listRounds, paths, type RoundSummary } from '../../services/pilot';
import styles from './RoundPage.module.scss';

/**
 * Where a signed-in person lands in the pilot build (`/`), and "Your rounds"
 * in the full app (`/rounds`). An invite that was tapped and not finished goes
 * first. One round: straight to its home. Several: a short list. None: a line
 * that says to open the invite link. Shared file (the chair's).
 */
const PilotLanding: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const [rounds, setRounds] = useState<RoundSummary[] | null>(null);
  const pending = invites.pendingInvite();

  useEffect(() => {
    if (pending) return;
    let current = true;
    listRounds('')
      .then((found) => { if (current) setRounds(found); })
      .catch((error) => {
        console.error('[Pilot] could not list the rounds', error);
        if (current) setRounds([]);
      });
    return () => { current = false; };
  }, [pending]);

  if (pending) return <Navigate to={`/invite?${invites.INVITE_PARAM}=${pending}`} replace />;
  if (rounds?.length === 1) return <Navigate to={paths.roundPath(rounds[0].ref)} replace />;

  return (
    <>
      <AppHeader title={t('pilot.shared.rounds.title', 'Your rounds')} />
      <main id="main" tabIndex={-1} className={styles.main}>
        {rounds === null ? (
          <div className="loading-container" role="status">
            <div className="loading-spinner"></div>
            <p>{t('pilot.shared.rounds.loading', 'Looking for your round…')}</p>
          </div>
        ) : rounds.length === 0 ? (
          <EmptyState
            icon={<MailOpen size={48} aria-hidden />}
            title={t('pilot.shared.rounds.none.title', 'You are not in a round yet')}
            message={t('pilot.shared.rounds.none.body', 'Open the invite link you were sent. It brings you to your round.')}
          />
        ) : (
          <ul className={styles.list}>
            {rounds.map((r) => (
              <Card as="li" key={`${r.ref.community}/${r.ref.round}`}>
                <h2 className={styles.listTitle}>{r.title}</h2>
                <p className={styles.listMeta}>{r.communityName}</p>
                <Button onClick={() => navigate(paths.roundPath(r.ref))}>{t('pilot.shared.rounds.open', 'Open')}</Button>
              </Card>
            ))}
          </ul>
        )}
      </main>
    </>
  );
};

export default PilotLanding;
