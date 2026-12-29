import React from 'react';
import { useCountPending } from '../../hooks/useCountPending';
import { useT } from '../../i18n';

/** On a list's row of a result: that voting has closed and the count may still run. Nothing for any other result. */
const CountPending: React.FC<{ issueId: string; className?: string }> = ({ issueId, className }) => {
  const t = useT();
  if (!useCountPending(issueId)) return null;
  return (
    <span className={className}>
      {t('council.v.listCounting', 'Voting has closed. The result shows once the ballots are counted.')}
    </span>
  );
};

export default CountPending;
