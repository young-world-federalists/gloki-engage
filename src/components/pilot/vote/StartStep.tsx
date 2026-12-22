import React from 'react';
import { EyeOff, Files, UserRoundX } from 'lucide-react';
import { Button } from '../../shared';
import { useI18n } from '../../../i18n';
import type { BallotKind } from '../../../services/pilot';
import { ballotCheckText, WhatIs, whenText } from '../shared';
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

/**
 * What is about to happen, then the optional research choice, before any ballot
 * is shown. Short enough that "Start" is near on a small phone: what a person
 * must know stands open, the reasons are one tap away.
 */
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
              : t('pilot.vote.start.two', 'You fill in two ballots about the same {n} drafts and send them together.', { n: drafts })}{' '}
            {decides === 'approval'
              ? t('pilot.vote.start.approvalDecides', 'The approval ballot decides. The quadratic ballot is for comparison and breaks a tie.')
              : t('pilot.vote.start.quadraticDecides', 'The quadratic ballot decides. The approval ballot is for comparison and breaks a tie.')}
          </span>
        </li>
        <li>
          <EyeOff size={20} aria-hidden />
          <span>
            {t('pilot.vote.start.secret', 'No name is attached to a ballot. Ballots stay sealed until voting closes, {when}. After that, anyone can check the count.', { when: whenText(closesAt, locale) })}
            <span className={styles.aside}>
              {t('pilot.vote.start.together', 'Your two ballots travel together, so someone who studies the public ledger may be able to tell that one person sent both.')}{' '}
              {t('pilot.vote.start.seen', 'The people who run the ballot boxes can see that you voted, and when.')}{' '}
              {ballotCheckText(t)}
            </span>
          </span>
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
      <WhatIs question={t('pilot.vote.start.why', 'Why two ballots, and where do they go?')}>
        <p>{t('pilot.vote.start.whyTwo', 'Two, so that the result can show whether another way of voting would have chosen a different draft.')}</p>
        <p>{t('pilot.vote.boxes.box', 'A ballot box is a computer that takes in sealed ballots. There are two, kept by different people, and neither can open a ballot alone.')}</p>
        <p>{t('pilot.vote.boxes.ledger', 'The boxes put the ballots on the public ledger, the round’s public record of ballots. Anyone can read it and, after voting closes, count the ballots there again.')}</p>
        <p>{t('pilot.vote.start.fewAtOnce', 'If few people vote around the same time as you, one of the people who run the boxes may be able to work out which ballot is yours, and read it after voting closes.')}</p>
      </WhatIs>
      <ResearchChoiceCard />
      <div className={styles.actions}>
        <Button size="lg" fullWidth onClick={onStart}>{t('pilot.vote.start.go', 'Start')}</Button>
        <p className={styles.quiet}>{t('pilot.vote.start.device', 'About five minutes, on this device and in this browser.')}</p>
      </div>
    </>
  );
};

export default StartStep;
