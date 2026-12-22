import React from 'react';
import { Badge } from '../../shared';
import { useT } from '../../../i18n';

/** What a ballot is for: the same words wherever one is shown. */
const BallotBadge: React.FC<{ decides: boolean }> = ({ decides }) => {
  const t = useT();
  return <Badge>{decides ? t('pilot.vote.decides', 'Decides the result') : t('pilot.vote.compares', 'For comparison')}</Badge>;
};

export default BallotBadge;
