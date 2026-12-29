import type React from 'react';
import type { MandateState } from '../../hooks/useMandate';
import type { MandateRecord } from '../../services/pathway/mandateRecord';

export interface SecretCountProps {
  issueId: string;
  communityId: string;
  /** Where the result page stands: 'counting' (closed, not out), 'uncounted' (nothing opened in time), 'ready' (the result is shown). */
  state: MandateState;
  /** The result on screen, to hold a check of the totals against; null while there is none. */
  record?: MandateRecord | null;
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
