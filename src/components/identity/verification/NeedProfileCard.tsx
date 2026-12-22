import React, { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Card, PersonFigure } from '../../shared';
import { useT } from '../../../i18n';
import { askInParams } from '../../../utils/vouchRequest';
import { rememberPendingAsk } from './pendingAsk';
import styles from './VerificationHub.module.scss';

/**
 * Shown in place of the ask field to a person with no profile yet: the person
 * they ask sees a name, so the profile comes first. If the page was opened
 * from a verified person's link, the link is remembered for after the welcome.
 */
const NeedProfileCard: React.FC = () => {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const ask = askInParams(params);

  useEffect(() => {
    if (ask) rememberPendingAsk(ask);
  }, [ask]);

  return (
    <Card className={styles.statusCard}>
      <div className={styles.status}>
        <PersonFigure state="notYet" size={28} />
        <div className={styles.statusWords}>
          <h2 className={styles.cardTitle}>
            {t('verification.needProfile.title', 'First, tell them who you are')}
          </h2>
          <p className={styles.statusBody}>
            {t('verification.needProfile.body', 'The person you ask needs to see your name. It takes one minute.')}
          </p>
        </div>
      </div>
      <div>
        <Button onClick={() => navigate('/welcome')}>
          {t('verification.needProfile.cta', 'Create my profile')}
        </Button>
      </div>
    </Card>
  );
};

export default NeedProfileCard;
