import React, { useState } from 'react';
import { Ticket } from 'lucide-react';
import { Banner, Button, useToast } from '../../shared';
import { PaperInfo, errorText, isUnsure, type Loaded } from '../shared';
import { fromIcon } from '../join/fromIcon';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { takePaperHere, type PaperPlace } from '../../../services/pilot';
import styles from './RoundHome.module.scss';

/** A paper just taken can show a little later: the node's own copy follows the network. */
const LATE_MS = 3000;

/**
 * While writing is on: whether this very browser holds the person's ballot
 * paper, and the way to take one here while that is still possible. Once
 * voting is open the list of voters is closed.
 */
const BallotPaper: React.FC<{ paper: Loaded<PaperPlace | null> }> = ({ paper }) => {
  const t = useT();
  const toast = useToast();
  const { ref } = useRound();
  const [taking, setTaking] = useState(false);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<unknown>();
  const { data: place, reload } = paper;

  if (!place) {
    if (paper.error === undefined) return null;
    return (
      <Banner tone="warning" title={t('pilot.home.paper.unread', 'Your ballot paper could not be checked')}>
        <p className={styles.bannerWords}>{errorText(t, paper.error)}</p>
        <Button variant="secondary" onClick={reload}>{t('pilot.shared.tryAgain', 'Try again')}</Button>
      </Banner>
    );
  }

  if (place === 'here') {
    return (
      <div className={styles.paper}>
        <Ticket size={20} aria-hidden className={styles.paperIcon} />
        <div>
          <span>{t('pilot.home.paper.have', 'Your ballot paper is in this browser. Vote from here, on this device.')}</span>
          <PaperInfo />
        </div>
      </div>
    );
  }

  const take = async () => {
    setTaking(true);
    setError(undefined);
    try {
      await takePaperHere(ref);
      setAsked(true);
      toast.show({ message: t('pilot.home.paper.taken', 'You can vote from this device'), tone: 'success' });
      reload();
      window.setTimeout(reload, LATE_MS);
    } catch (problem) {
      console.error('[Pilot] could not take a ballot paper', problem);
      setError(problem);
      // It may have been registered all the same: the page looks, and says so if it was.
      if (isUnsure(problem)) { reload(); window.setTimeout(reload, LATE_MS); }
    } finally {
      setTaking(false);
    }
  };

  const elsewhere = place === 'elsewhere';
  const iconWords = elsewhere ? fromIcon(t) : null;
  return (
    <Banner
      tone="warning"
      title={elsewhere
        ? t('pilot.home.paper.elsewhere.title', 'You cannot vote from this browser yet')
        : t('pilot.home.paper.none.title', 'You have no ballot paper yet')}
    >
      {iconWords && <p className={styles.bannerWords}>{iconWords}</p>}
      <p className={styles.bannerWords}>
        {asked && !paper.loading
          ? t('pilot.home.paper.slow', 'You asked for one and it does not show yet. Wait a minute, then try again. If it stays like this, tell the organizer.')
          : elsewhere
            ? t('pilot.home.paper.elsewhere.body', 'Your ballot paper is in another browser or on another phone. Vote from there, or choose this device now. Once voting opens, you can no longer change it.')
            : t('pilot.home.paper.none.body', 'Without one you cannot vote. Take it on the phone and in the browser you will vote with, because your vote must be cast from there.')}
      </p>
      {elsewhere && <p className={styles.bannerWords}>{t('pilot.home.paper.elsewhere.other', 'If you choose this device, the other one can no longer vote in this round.')}</p>}
      {error !== undefined && <p className={styles.bannerWords} role="alert">{errorText(t, error)}</p>}
      <Button variant="secondary" loading={taking} onClick={() => void take()}>
        {(error !== undefined && !isUnsure(error)) || asked
          ? t('pilot.shared.tryAgain', 'Try again')
          : elsewhere ? t('pilot.home.paper.elsewhere.take', 'Vote from this device instead') : t('pilot.home.paper.take', 'Take my ballot paper')}
      </Button>
      <PaperInfo />
    </Banner>
  );
};

export default BallotPaper;
