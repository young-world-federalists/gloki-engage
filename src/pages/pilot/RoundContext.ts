import { createContext, useContext } from 'react';
import type { Round, RoundPhase, RoundRef, TwoBallotState } from '../../services/pilot';

/** What every page of a round gets from the round's layout (RoundPage.tsx). */
export interface RoundContextValue {
  /** The round's address, from the route. */
  ref: RoundRef;
  /** The round, loaded. Pages inside the layout never see it missing. */
  round: Round;
  /**
   * The two polls for this device, read once when the round has a ballot and
   * again on `reloadBallots`; null before that or when the read failed. The
   * layout never polls it on a timer (the ballot's reading rules, CLAUDE.md).
   */
  ballots: TwoBallotState | null;
  /** What to say when the last read of the polls failed because this device's date or time is wrong; null otherwise. */
  wrongClock: string | null;
  /** The phase, refined with the polls' state when it is known. */
  phase: RoundPhase;
  /** Whether the signed-in person is the organizer. */
  isOrganizer: boolean;
  /**
   * Reads the round again (after a write that changes it). `saved`: what that
   * write changed, which the page shows if the read fails.
   */
  reload: (saved?: Partial<Round>) => Promise<void>;
  /** Reads the two polls again. */
  reloadBallots: () => Promise<void>;
}

export const RoundContext = createContext<RoundContextValue | null>(null);

/** The round a pilot screen is in. Only inside `/round/...`. */
export function useRound(): RoundContextValue {
  const value = useContext(RoundContext);
  if (!value) throw new Error('useRound must be used inside a round page');
  return value;
}
