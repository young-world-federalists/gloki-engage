import React from 'react';
import { EyeOff, Files, Scale, Smartphone } from 'lucide-react';
import { Button } from '../../shared';
import { useI18n } from '../../../i18n';
import type { BallotKind } from '../../../services/pilot';
import { whenText } from '../shared';
import ResearchChoiceCard from '../reflect/ResearchChoiceCard';
import styles from './vote.module.scss';

interface StartStepProps {
  drafts: number;
  decides: BallotKind;
  closesAt: number;
  onStart: () => void;
}

/** What is about to happen, then the optional research choice, before any ballot is shown. */
const StartStep: React.FC<StartStepProps> = ({ drafts, decides, closesAt, onStart }) => {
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
          </span>
        </li>
        <li>
          <EyeOff size={20} aria-hidden />
          <span>
            {t('pilot.vote.start.hidden', 'No name is attached to a ballot. Results stay hidden until voting closes, {when}.', { when: whenText(closesAt, locale) })}
          </span>
        </li>
        <li>
          <Smartphone size={20} aria-hidden />
          <span>{t('pilot.vote.start.device', 'Vote from this phone and this browser. It takes about five minutes.')}</span>
        </li>
      </ul>
      <ResearchChoiceCard />
      <div className={styles.actions}>
        <Button size="lg" fullWidth onClick={onStart}>{t('pilot.vote.start.go', 'Start')}</Button>
      </div>
    </>
  );
};

export default StartStep;
