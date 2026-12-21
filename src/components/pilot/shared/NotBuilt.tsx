import React from 'react';
import { Construction } from 'lucide-react';
import { EmptyState } from '../../shared';

/**
 * A pilot screen's placeholder until its package builds it. Never shipped:
 * the last package to land deletes this file. English only on purpose.
 */
const NotBuilt: React.FC<{ screen: string; owner: string }> = ({ screen, owner }) => (
  <EmptyState
    icon={<Construction size={48} aria-hidden />}
    title={screen}
    message={`This pilot screen is not built yet (${owner}).`}
  />
);

export default NotBuilt;
