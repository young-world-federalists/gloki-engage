import React from 'react';
import { useCountPending } from '../../hooks/useCountPending';
import { useT } from '../../i18n';

/** On a list's row of a result: that voting has closed and, just after the close, that the count may still run. Nothing for any other result. */
const CountPending: React.FC<{ issueId: string; className?: string }> = ({ issueId, className }) => {
  const t = useT();
  const pending = useCountPending(issueId);
  if (!pending) return null;
  return (
    <span className={className}>
      {pending === 'counting'
        ? t('council.v.listCounting', 'Voting has closed. The result shows once the ballots are counted.')
        : t('council.v.listClosed', 'Voting has closed. Open it to see if the result is out.')}
    </span>
  );
};

export default CountPending;
