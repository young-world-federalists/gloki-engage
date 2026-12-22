import React from 'react';
import { Banner } from '../../shared';
import { useT } from '../../../i18n';

/** In the last minutes a ballot no longer waits for others: said before the person starts and before they send. */
const AloneWarning: React.FC = () => {
  const t = useT();
  return (
    <Banner tone="warning">
      {t('pilot.vote.alone', 'Voting closes in less than 10 minutes. A ballot sent now reaches the public ledger at once, on its own, and not in a group with others.')}
    </Banner>
  );
};

export default AloneWarning;
