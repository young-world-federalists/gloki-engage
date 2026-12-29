import React, { useState } from 'react';
import { useT } from '../../../../i18n';
import { Banner, Button } from '../../../shared';
import styles from './SecretVote.module.scss';

interface MakeOpenVoteProps {
  /** The closing time in the card's field, in the reader's words. */
  date: string;
  /** Whether that time is one an open vote can have. */
  fits: boolean;
  /** False while the card still asks whether a time months away is meant. */
  sure: boolean;
  onConfirm: () => Promise<void>;
}

/** "Make it an open vote": for a vote planned as secret that has no ballot yet, asked about before it is done. */
const MakeOpenVote: React.FC<MakeOpenVoteProps> = ({ date, fits, sure, onConfirm }) => {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const confirm = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await onConfirm();
    } catch (err) {
      console.error('Failed to make the vote open:', err);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  if (!asking) {
    return <Button variant="ghost" size="sm" onClick={() => setAsking(true)}>{t('pathway.voteSetup.makeOpen', 'Make it an open vote')}</Button>;
  }
  return (
    <Banner tone="warning" title={t('pathway.voteSetup.makeOpenTitle', 'Make it an open vote?')}>
      {t('pathway.voteSetup.makeOpenBody', 'It will not be secret: everyone who can read this issue will see who gave hearts to what. Members can vote at once, and this cannot be undone.')}{' '}
      {fits
        ? t('pathway.voteSetup.makeOpenCloses', 'Voting closes {date}, the time chosen above.', { date })
        : t('pathway.voteSetup.makeOpenTime', 'An open vote lasts at least 24 hours. Choose a later closing time above first.')}
      {failed && <p className={styles.refused}>{t('pathway.voteSetup.makeOpenFailed', 'The vote could not be changed to an open vote just now.')}</p>}
      <div className={styles.below}>
        <Button size="sm" variant="secondary" loading={saving} disabled={!fits || !sure} onClick={() => void confirm()}>{t('pathway.voteSetup.makeOpenYes', 'Yes, make it an open vote')}</Button>{' '}
        <Button size="sm" variant="ghost" disabled={saving} onClick={() => setAsking(false)}>{t('common.cancel', 'Cancel')}</Button>
      </div>
    </Banner>
  );
};

export default MakeOpenVote;
