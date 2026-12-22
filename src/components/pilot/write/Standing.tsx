import React from 'react';
import { CircleCheck, UserPlus, CircleMinus } from 'lucide-react';
import { rules, type Draft } from '../../../services/pilot';
import { useRound } from '../../../pages/pilot/RoundContext';
import { useT } from '../../../i18n';
import { useWritingOpen } from './writing';
import styles from './write.module.scss';

/** Where a draft stands with the ballot, in one plain line. Never a number to compare drafts by. */
const Standing: React.FC<{ draft: Draft }> = ({ draft }) => {
  const t = useT();
  const { round, ballots } = useRound();
  const open = useWritingOpen();
  const listed = open ? null : ballots?.approval?.draftIds;
  const on = listed ? listed.includes(draft.id) : rules.reachesBallot(draft, round.settings);
  const missing = round.settings.minCosigners - rules.cosignersBesidesAuthor(draft);

  const Icon = on ? CircleCheck : open ? UserPlus : CircleMinus;
  let words: string;
  if (on) words = t('pilot.write.standing.on', 'On the ballot list');
  else if (!open) words = t('pilot.write.standing.off', 'Not on the ballot list. It had too few co-signers when writing closed.');
  else if (missing === 1) words = t('pilot.write.standing.needsOne', 'Needs one more co-signer to reach the ballot');
  else words = t('pilot.write.standing.needs', 'Needs {n} more co-signers to reach the ballot', { n: missing });

  return (
    <p className={styles.standing}>
      <Icon size={18} aria-hidden className={styles.standingIcon} />
      <span>{words}</span>
    </p>
  );
};

export default Standing;
