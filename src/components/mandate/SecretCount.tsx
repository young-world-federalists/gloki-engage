import type React from 'react';
import type { MandateState } from '../../hooks/useMandate';

export interface SecretCountProps {
  issueId: string;
  communityId: string;
  /** Where the result page stands: 'counting' (closed, not out), 'uncounted' (nothing opened in time), 'ready' (the result is shown). */
  state: MandateState;
  /** Reads the result again, after this device counted. */
  refresh: () => void;
}

/**
 * What a member can check or do about a closed secret vote's count, under its result: shown on the
 * issue page's Result and on the result's own page, and only for an issue that points to a secret ballot.
 * Filled by team count (H8-6, H8-7).
 */
const SecretCount: React.FC<SecretCountProps> = () => null;

export default SecretCount;
