import React from 'react';
import NotBuilt from '../shared/NotBuilt';
import type { RecordRef } from '../../../services/pilot';

/**
 * The public result: readable with no account, in both data layers. Reads only
 * through `readPublicResult` (unsigned). Rendered inside `PublicFrame` by
 * src/pages/pilot/PublicResultPage.tsx, which owns the page's frame. Owner: W5.
 */
const PublicResult: React.FC<{ record: RecordRef }> = ({ record }) => (
  <NotBuilt screen={`Result ${record.record.slice(0, 10)}`} owner="W5" />
);

export default PublicResult;
