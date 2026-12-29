import type { BallotKind, SendOutcome } from '../../../services/pilot';

// What a person has chosen so far, kept in this tab so that a reload does not
// lose it, and nowhere else: whoever borrows the phone later must not find it.
// Cleared once both ballots have been sent; one left out of a Send keeps its
// choices. A ballot that is made is kept on the device by the services
// (`unsentChoices`), and any tab can send it again.

export type Step = 'start' | 'first' | 'second' | 'review';
export type Failure = SendOutcome['failed'][number];

export interface Visit {
  step: Step;
  approval: number[];
  quadratic: Record<number, number>;
  /** The review was reached once: a ballot opened again leads back to it. */
  reviewed: boolean;
  /** The person sent the deciding ballot alone and now adds the other. */
  adding: boolean;
  /** Ballots that did not arrive at the last Send. */
  failed: Pick<Failure, 'kind' | 'reason'>[];
}

export const NEW_VISIT: Visit = { step: 'start', approval: [], quadratic: {}, reviewed: false, adding: false, failed: [] };

const STEPS: readonly unknown[] = ['start', 'first', 'second', 'review'];
const KINDS: readonly unknown[] = ['approval', 'quadratic'];
const REASONS: readonly unknown[] = ['network', 'box', 'refused', 'closed', 'closed-here', 'unknown'];

/** What the keys of a person's visits to a round begin with, in this tab's storage. */
const visitsOf = (demo: boolean, me: string | null | undefined, round: string): string => `gloki.pilot.vote.${demo ? 'demo' : 'real'}.${me ?? ''}.${round}.`;

/** The key of a visit. It belongs to one person and one ballot: another one starts afresh. */
export const visitKey = (demo: boolean, me: string | null | undefined, round: string, labels: readonly string[]): string =>
  visitsOf(demo, me, round) + labels.join(',');

/** Whether the ballot boxes said, at this tab's last Send in the round, that voting has closed. Asks nobody. */
export function boxesSaidClosed(demo: boolean, me: string | null | undefined, round: string): boolean {
  try {
    return Object.keys(sessionStorage)
      .some((key) => key.startsWith(visitsOf(demo, me, round)) && readVisit(key, []).failed.some((f) => f.reason === 'closed'));
  } catch {
    return false;
  }
}

/** The visit kept under `key`; anything that does not fit this ballot is left out. */
export function readVisit(key: string, draftIds: readonly number[]): Visit {
  try {
    const kept = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Partial<Visit> | null;
    if (!kept) return NEW_VISIT;
    const votes = Object.entries(kept.quadratic ?? {})
      .filter(([id, n]) => draftIds.includes(Number(id)) && Number.isInteger(n) && n > 0);
    return {
      step: STEPS.includes(kept.step) ? kept.step as Step : 'start',
      approval: Array.isArray(kept.approval) ? draftIds.filter((id) => kept.approval!.includes(id)) : [],
      quadratic: Object.fromEntries(votes),
      reviewed: kept.reviewed === true,
      adding: kept.adding === true,
      failed: Array.isArray(kept.failed) ? kept.failed.filter((f) => KINDS.includes(f?.kind) && REASONS.includes(f?.reason)) : [],
    };
  } catch {
    return NEW_VISIT;
  }
}

export function keepVisit(key: string, visit: Visit): void {
  try {
    if (visit === NEW_VISIT) sessionStorage.removeItem(key);
    // The code to paste in is not kept here: the device has it (`pasteCode`).
    else sessionStorage.setItem(key, JSON.stringify({ ...visit, failed: visit.failed.map(({ kind, reason }) => ({ kind, reason })) }));
  } catch {
    // A browser without storage loses the choices on a reload and nothing else.
  }
}

export const otherKind = (kind: BallotKind): BallotKind => (kind === 'approval' ? 'quadratic' : 'approval');
