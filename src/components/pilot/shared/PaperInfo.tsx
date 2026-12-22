import React from 'react';
import { useT } from '../../../i18n';
import { paperText } from './paperText';
import WhatIs from './WhatIs';

/** The ballot paper explained, for whoever meets it on the way in or on the round's home. */
const PaperInfo: React.FC<{ question?: string }> = ({ question }) => {
  const t = useT();
  return (
    <WhatIs question={question ?? t('pilot.join.paper.question', 'What is a ballot paper?')}>
      <p>{paperText(t)}</p>
      <p>{t('pilot.join.paper.keep', 'Do not use a private window, and do not clear this browser’s data before you have voted.')}</p>
    </WhatIs>
  );
};

export default PaperInfo;
