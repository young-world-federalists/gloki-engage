import React from 'react';
import { useT } from '../../../i18n';
import { WhatIs, ballotCheckText, boxText } from '../shared';

/** The ballot boxes and the public ledger, explained where a voter meets them. */
const BoxInfo: React.FC = () => {
  const t = useT();
  return (
    <WhatIs question={t('pilot.vote.boxes.question', 'What are the ballot boxes and the public ledger?')}>
      <p>{boxText(t)}</p>
      <p>{t('pilot.vote.boxes.ledger', 'The boxes put the ballots on the public ledger, the round’s public record of ballots. Anyone can read it and, after voting closes, count the ballots there again.')}</p>
      {ballotCheckText(t) && <p>{ballotCheckText(t)}</p>}
    </WhatIs>
  );
};

export default BoxInfo;
