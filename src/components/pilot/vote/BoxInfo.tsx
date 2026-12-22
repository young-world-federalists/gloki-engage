import React from 'react';
import { useT } from '../../../i18n';
import { WhatIs, ballotCheckText } from '../shared';

/** The ballot boxes and the public ledger, explained where a voter meets them. */
const BoxInfo: React.FC = () => {
  const t = useT();
  return (
    <WhatIs question={t('pilot.vote.boxes.question', 'What are the ballot boxes and the public ledger?')}>
      <p>{t('pilot.vote.boxes.box', 'A ballot box is a computer that takes in sealed ballots. There are two, kept by different people, and neither can open a ballot alone.')}</p>
      <p>{t('pilot.vote.boxes.ledger', 'The boxes put the ballots on the public ledger, the round’s public record of ballots. Anyone can read it and, after voting closes, count the ballots there again.')}</p>
      <p>{ballotCheckText(t)}</p>
    </WhatIs>
  );
};

export default BoxInfo;
