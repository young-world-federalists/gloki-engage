// Opening the solutions of a short issue: two moves of the contract, problem to
// discussion and discussion to proposals, each with the mover's passkey. The
// second can fail or be cancelled after the first went through. The issue is
// then half open: members can already add and back solutions, and a mover
// finishes later. This file only says how far the calls got; MoveOnPanel
// writes the record and shows it. No imports at run time, so Node tests it.
import type { Step } from '../../../types/pathway';

export type OpenOutcome =
  | { at: 'proposals' }
  /** The first move is done, the second is not (or its answer was lost: see `error`). */
  | { at: 'discussion'; error: unknown }
  /** Nothing is done that we know of. */
  | { at: 'problem'; error: unknown };

/**
 * Makes the moves that are left, in order, and stops at the first that throws. `from` is the
 * contract's step as just read: from `discussion` the first move is never made again.
 */
export async function openSolutions(move: (to: Step) => Promise<void>, from: 'problem' | 'discussion'): Promise<OpenOutcome> {
  if (from === 'problem') {
    try {
      await move('discussion');
    } catch (error) {
      return { at: 'problem', error };
    }
  }
  try {
    await move('proposals');
  } catch (error) {
    return { at: 'discussion', error };
  }
  return { at: 'proposals' };
}

/**
 * What the contract's step, read after a window that gave no answer, says about an opening:
 * 'open', 'half' (the second move is left), 'past' (someone moved the issue further), 'same'
 * (nothing went through so far) or 'unknown' (no step came back, or one from before what is known).
 */
export type OpeningSoFar = 'open' | 'half' | 'past' | 'same' | 'unknown';

/**
 * `from` is the contract's step when the opening was asked for, `reached` how far it got for certain
 * (`OpenOutcome.at`). A closed window may have been signed, so only this says whether to ask again.
 */
export function openingSoFar(stage: Step | null, from: 'problem' | 'discussion', reached: 'problem' | 'discussion'): OpeningSoFar {
  switch (stage) {
    case 'proposals':
      return 'open';
    case 'vote':
    case 'mandate':
      return 'past';
    case 'discussion':
      return from === 'problem' ? 'half' : 'same';
    case 'problem':
      // The first move went through: a node that still answers `problem` is behind.
      return from === 'problem' && reached === 'problem' ? 'same' : 'unknown';
    default:
      return 'unknown';
  }
}
