import React from 'react';

// Placeholder until the reflect package lands: the short optional survey
// (docs/PILOT.md, decision 13). Renders nothing unless the person opted in.
const SurveyBlock: React.FC<{ moment: 'after-sending' | 'after-result'; onDone?: () => void }> = () => null;

export default SurveyBlock;
