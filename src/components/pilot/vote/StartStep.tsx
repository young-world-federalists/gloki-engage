import React from 'react';
import { EyeOff, Files, Scale, Smartphone, UserRoundX } from 'lucide-react';
import { Button } from '../../shared';
import { useI18n } from '../../../i18n';
import type { BallotKind } from '../../../services/pilot';
import { ballotCheckText, whenText } from '../shared';
import AloneWarning from './AloneWarning';
import ResearchChoiceCard from '../reflect/ResearchChoiceCard';
import styles from './vote.module.scss';

interface StartStepProps {
  drafts: number;
  decides: BallotKind;
  closesAt: number;
  /** Members with a ballot paper who are not on the list of voters. */
  absent: number;
  /** The close is so near that a ballot no longer waits for others. */
  alone: boolean;
  onStart: () => void;
}

/** What is about to happen, then the optional research choice, before any ballot is shown. */
const StartStep: React.FC<StartStepProps> = ({ drafts, decides, closesAt, absent, alone, onStart }) => {
  const { t, locale } = useI18n();
  return (
    <>
      <ul className={styles.facts}>
        <li>
          <Files size={20} aria-hidden />
          <span>
            {drafts === 1
              ? t('pilot.vote.start.twoOne', 'You fill in two ballots about the same draft and send them together.')
              : t('pilot.vote.start.two', 'You fill in two ballots about the same {n} drafts and send them together.', { n: drafts })}
          </span>
        </li>
        <li>
          <Scale size={20} aria-hidden />
          <span>
            {decides === 'approval'
              ? t('pilot.vote.start.approvalDecides', 'The approval ballot decides. The quadratic ballot is recorded for comparison and breaks a tie.')
              : t('pilot.vote.start.quadraticDecides', 'The quadratic ballot decides. The approval ballot is recorded for comparison and breaks a tie.')}
            <span className={styles.aside}>
              {t('pilot.vote.start.whyTwo', 'Why two? So that the result can show whether another way of voting would have chosen a different draft.')}
            </span>
          </span>
        </li>
        <li>
          <EyeOff size={20} aria-hidden />
          <span>
            {t('pilot.vote.start.secret', 'No name is attached to a ballot. Ballots stay sealed until voting closes, {when}. After that, anyone can check the count.', { when: whenText(closesAt, locale) })}
            <span className={styles.aside}>
              {t('pilot.vote.start.together', 'Your two ballots travel together, so someone who studies the ledger may be able to tell that the same person sent both. No name is attached to either.')}
            </span>
            <span className={styles.aside}>{ballotCheckText(t)}</span>
          </span>
        </li>
        <li>
          <Smartphone size={20} aria-hidden />
          <span>{t('pilot.vote.start.device', 'Vote from this device and this browser. It takes about five minutes.')}</span>
        </li>
        {absent > 0 && (
          <li>
            <UserRoundX size={20} aria-hidden />
            <span>
              {absent === 1
                ? t('pilot.vote.start.absentOne', '1 member with a ballot paper is not on the list of voters.')
                : t('pilot.vote.start.absent', '{n} members with a ballot paper are not on the list of voters.', { n: absent })}
              <span className={styles.aside}>
                {t('pilot.vote.start.absentWhy', 'Anyone who joined after voting opened is not on it. If somebody who joined earlier cannot vote, tell the organizer.')}
              </span>
            </span>
          </li>
        )}
      </ul>
      {alone && <AloneWarning />}
      <ResearchChoiceCard />
      <div className={styles.actions}>
        <Button size="lg" fullWidth onClick={onStart}>{t('pilot.vote.start.go', 'Start')}</Button>
      </div>
    </>
  );
};

export default StartStep;
