import React, { useState } from 'react';
import { Ticket } from 'lucide-react';
import { Banner, Button } from '../../shared';
import { PaperInfo, errorText, type Loaded } from '../shared';
import { useT } from '../../../i18n';
import { useRound } from '../../../pages/pilot/RoundContext';
import { joinRound, rules, type Member } from '../../../services/pilot';
import styles from './RoundHome.module.scss';

/** While writing is on: whether this person holds a ballot paper, and a way to take one. Later the list is closed. */
const BallotPaper: React.FC<{ me: string; members: Loaded<Member[]> }> = ({ me, members }) => {
  const t = useT();
  const { ref, phase } = useRound();
  const [taking, setTaking] = useState(false);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<unknown>();

  if (!members.data || phase !== 'writing') return null;
  const mine = members.data.find((m) => rules.sameAgent(m.agent, me));

  if (mine?.hasPaper) {
    return (
      <div className={styles.paper}>
        <Ticket size={20} aria-hidden className={styles.paperIcon} />
        <div>
          <span>{t('pilot.home.paper.have', 'You hold a ballot paper. Vote from the phone and browser you joined with.')}</span>
          <PaperInfo />
        </div>
      </div>
    );
  }

  const take = async () => {
    setTaking(true);
    setError(undefined);
    try {
      await joinRound(ref);
      setAsked(true);
      members.reload();
    } catch (problem) {
      console.error('[Pilot] could not take a ballot paper', problem);
      setError(problem);
    } finally {
      setTaking(false);
    }
  };

  return (
    <Banner tone="warning" title={t('pilot.home.paper.none.title', 'You have no ballot paper yet')}>
      <p className={styles.bannerWords}>
        {asked && !members.loading
          ? t('pilot.home.paper.slow', 'You asked for one and it does not show yet. Wait a minute, then try again. If it stays like this, tell the organizer.')
          : t('pilot.home.paper.none.body', 'Without one you cannot vote. Take it on the phone and in the browser you will vote with, because your vote must be cast from there.')}
      </p>
      <PaperInfo />
      {error !== undefined && <p className={styles.bannerWords} role="alert">{errorText(t, error)}</p>}
      <Button variant="secondary" loading={taking} onClick={() => void take()}>
        {error !== undefined || asked ? t('pilot.shared.tryAgain', 'Try again') : t('pilot.home.paper.take', 'Take my ballot paper')}
      </Button>
    </Banner>
  );
};

export default BallotPaper;
