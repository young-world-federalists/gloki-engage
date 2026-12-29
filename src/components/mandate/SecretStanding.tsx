import React from 'react';
import { Banner, ErrorState } from '../shared';
import { useI18n } from '../../i18n';

/** A result that could not be read, said as that and never as "nobody voted". The page reads again by itself too. */
export const NotRead: React.FC<{ state: 'error' | 'unread' | 'unusable'; onRetry: () => void }> = ({ state, onRetry }) => {
  const { t } = useI18n();
  if (state === 'unusable') {
    return <Banner tone="warning">{t('council.v.unusable', 'This was a secret vote that this app cannot open, so it cannot show the result here.')}</Banner>;
  }
  return (
    <ErrorState
      message={state === 'unread'
        ? t('council.v.unread', 'The ballots of this vote could not be read just now. This says nothing about the result. The page tries again by itself.')
        : t('council.v.resultUnread', 'The result did not load. The page tries again by itself.')}
      onRetry={onRetry}
    />
  );
};

/**
 * A secret ballot made on this device that is not among those of the closed vote. Its page used to say so on
 * the Vote step, which turns to the Result at the close. Told from what this device keeps: no request asks it.
 */
export const MissedBallot: React.FC = () => {
  const { t } = useI18n();
  return (
    <Banner tone="warning" title={t('mechanisms.secret.missedTitle', 'Your ballot did not reach a ballot box in time')}>
      {t('mechanisms.secret.missedBody', 'The vote has closed, so it cannot be counted.')}
    </Banner>
  );
};

/** Hearts left on an open ballot when voting closed: the ballot's own note went when the page turned to the Result. */
export const UnsentHearts: React.FC = () => {
  const { t } = useI18n();
  return (
    <Banner tone="warning">
      {t('council.v.heartsUnsent', 'Voting closed before you sent your hearts, so they are not in this result.')}
    </Banner>
  );
};
