import React from 'react';
import { Link } from 'react-router-dom';
import { Banner } from '../../shared';
import { paths } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useT } from '../../../i18n';
import styles from './write.module.scss';

/** Said on each writing screen once writing has closed: what that means, and where to go now. */
const Closed: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const t = useT();
  const { ref: address, phase } = useRound();
  return (
    <Banner tone="info" title={t('pilot.write.closed.title', 'Writing has closed')}>
      <p>{children}</p>
      {phase === 'writing' && <p>{t('pilot.write.closed.wait', 'The organizer opens the vote next.')}</p>}
      {phase === 'voting' && (
        <Link className={styles.bannerLink} to={paths.roundPath(address, 'vote')}>{t('pilot.write.closed.vote', 'Go to the ballots')}</Link>
      )}
      {(phase === 'counting' || phase === 'result') && (
        <Link className={styles.bannerLink} to={paths.roundPath(address, 'result')}>{t('pilot.write.closed.result', 'Go to the result')}</Link>
      )}
    </Banner>
  );
};

export default Closed;
