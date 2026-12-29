import React, { useEffect, useState } from 'react';
import AppHeader from '../AppHeader';
import { Banner, Button } from '../shared';
import { useT } from '../../i18n';
import { useAppSelector } from '../../store/hooks';
import { finishSetUp, lacksSetUp } from '../../services/contracts/glokiEngageCommunity';
import { errorKind, failureText, reportError } from '../../services/errorText';
import styles from '../../pages/CommunityView.module.scss';

/**
 * In place of "We could not open this community", for its founder: a members-only community whose
 * creation was cut short before it was set up refuses everyone, and only they can finish it. The app
 * has tried by itself first (fetchGlokiEngageCommunityDetails). Anyone else gets `otherwise`.
 */
const UnfinishedCommunity: React.FC<{
  communityId: string;
  onFinished: () => void;
  loading: React.ReactElement;
  otherwise: React.ReactElement;
}> = ({ communityId, onFinished, loading, otherwise }) => {
  const t = useT();
  const { serverUrl, digitalAgentContractId } = useAppSelector((s) => s.user);
  const [unfinished, setUnfinished] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let current = true;
    void lacksSetUp(communityId).then((yes) => current && setUnfinished(yes));
    return () => {
      current = false;
    };
  }, [communityId]);

  if (unfinished === null) return loading;
  if (!unfinished) return otherwise;

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      await finishSetUp(communityId, { node: serverUrl ?? '', profile: digitalAgentContractId ?? '' });
      onFinished();
    } catch (err) {
      reportError('UnfinishedCommunity.finish', err);
      // Closing the approval window is a choice, not a failure.
      if (!['declined', 'windowClosed'].includes(errorKind(err))) setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <AppHeader title={t('community.unfinished.title', 'This community is not ready yet')} />
      <main id="main" tabIndex={-1} className={styles.body}>
        <div className={styles.pageNote}>
          <p>{t('community.unfinished.body', 'Creating it was cut short, so nobody can open it, not even you. Only you can finish it.')}</p>
          {error != null && (
            <Banner tone="error">{failureText(error, t, (error) => t('community.unfinished.failed', 'It is still not ready. {error}', { error }))}</Banner>
          )}
          <Button variant="primary" loading={busy} onClick={() => void finish()}>
            {t('community.unfinished.finish', 'Finish creating it')}
          </Button>
        </div>
      </main>
    </div>
  );
};

export default UnfinishedCommunity;
