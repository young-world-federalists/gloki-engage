// What the vote's page says after a try to make or send a secret ballot (QVFlow, handleSecretCast).
import { BOXES_DIFFER, BOXES_UNCHECKED, SCOPE_REPEATED, type CastOutcome } from '../../../../services/contracts/secretBallot';

/**
 * `failed`: no ballot could be made. `unsent`: it is made and kept, and a box did not take its part.
 * `repeated`, `differ`, `unchecked`: none was made, for the reason castSecretVote names. `closed`:
 * voting closed before it was made. `earlier`: this browser already had one, with other hearts.
 */
export type CastNote = 'failed' | 'unsent' | 'repeated' | 'differ' | 'unchecked' | 'closed' | 'earlier';

/** After castSecretVote ended. `held` is what this device's ballot for the vote holds now, `asked` what was on screen; `hadOne`: the page already showed that ballot. */
export function noteOfOutcome(outcome: CastOutcome, held: readonly number[] | null, asked: readonly number[], hadOne: boolean): CastNote | false {
  if (outcome === 'failed') return 'unsent';
  return !hadOne && !!held && held.some((n, i) => n !== asked[i]) ? 'earlier' : false;
}

/** After it threw. */
export function noteOfError(err: unknown, hadOne: boolean): CastNote {
  if ((err as { code?: unknown } | null)?.code === 'poll-closed') return 'closed';
  const name = err instanceof Error ? err.name : '';
  if (name === SCOPE_REPEATED) return 'repeated';
  if (name === BOXES_DIFFER) return 'differ';
  if (name === BOXES_UNCHECKED) return 'unchecked';
  return hadOne ? 'unsent' : 'failed';
}

/** Whether the note is still true: after the close nothing goes again, and a ballot on the record needs nothing more. */
export function noteStands(note: CastNote, phase: 'open' | 'closed' | 'results', recorded: boolean): boolean {
  if (phase !== 'open') return note === 'closed';
  return note !== 'closed' && !(note === 'unsent' && recorded);
}
