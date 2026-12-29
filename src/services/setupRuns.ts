// One hand at a time on an issue's vote plan and secret ballot: starting the
// vote, setting its ballot up, or making it an open vote. Held for every tab of
// this browser where it has Web Locks, else for this page. And the set-ups this
// page runs: the work goes on when its card leaves the screen, so a card that
// comes back shows where it is. Other devices are not held back by this: every
// write reads the issue again first (services/contracts/issuePlan.ts, secretVote.ts).
import { SetUpStopped } from './contracts/ballotSetup.ts';
import type { SetupStep } from './contracts/secretBallot';

const lockName = (issueId: string): string => `gloki.vote.${issueId}`;
/** Held by this page. */
const held = new Set<string>();
const locks = (): LockManager | null => (typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : null);

/** Runs `work` as the only one on this issue's vote, or fails at once with `running`. */
export async function withVoteLock<T>(issueId: string, work: () => Promise<T>): Promise<T> {
  const taken = () => new SetUpStopped('running', 'This vote is being set up in another tab');
  if (held.has(issueId)) throw taken();
  held.add(issueId);
  try {
    const manager = locks();
    if (!manager) return await work();
    return await manager.request(lockName(issueId), { ifAvailable: true }, async (lock) => {
      if (!lock) throw taken();
      return work();
    });
  } finally {
    held.delete(issueId);
  }
}

/** Whether another tab of this browser is at work on this issue's vote. False where the browser cannot tell. */
export async function heldElsewhere(issueId: string): Promise<boolean> {
  const manager = locks();
  if (!manager || held.has(issueId)) return false;
  try {
    const { held: all } = await manager.query();
    return !held.has(issueId) && !!all?.some((lock) => lock.name === lockName(issueId));
  } catch {
    return false;
  }
}

/** A set-up of this page: the step it is at, or why the last one ended without a ballot. */
export interface SetUpRun {
  step: SetupStep | null;
  error: unknown;
  /** The last one went through: the issue has its secret ballot, whatever an earlier reading of it says. */
  done?: boolean;
}

/**
 * What the issue's set-up card shows: `done` from a set-up that went through until the page has read the
 * issue again (no button may start another), `busy` while one runs here or in another tab (`elsewhere`,
 * null until looked), `cutOff` when the last one on this device never ended (`leftOver`).
 */
export type SetUpCard = 'done' | 'busy' | 'cutOff' | 'ready';
export function setUpCard({ step, error, done }: SetUpRun, elsewhere: boolean | null, leftOver: boolean): SetUpCard {
  if (done) return 'done';
  if (step !== null || elsewhere) return 'busy';
  return leftOver && elsewhere !== null && !error ? 'cutOff' : 'ready';
}

const IDLE: SetUpRun = { step: null, error: null };
const runs = new Map<string, SetUpRun>();
const watchers = new Set<() => void>();
const put = (issueId: string, run: SetUpRun): void => {
  runs.set(issueId, run);
  for (const tell of watchers) tell();
};

export const setUpRun = (issueId: string): SetUpRun => runs.get(issueId) ?? IDLE;

export function watchSetUpRuns(tell: () => void): () => void {
  watchers.add(tell);
  return () => void watchers.delete(tell);
}

/** Runs a set-up and keeps its step and its end for the issue's card. Resolves with whether it went through. */
export async function runSetUp(issueId: string, work: (onStep: (step: SetupStep) => void) => Promise<unknown>): Promise<boolean> {
  if (setUpRun(issueId).step !== null) return false;
  put(issueId, { step: 'creating', error: null });
  try {
    await withVoteLock(issueId, () => work((step) => put(issueId, { step, error: null })));
    put(issueId, { ...IDLE, done: true });
    return true;
  } catch (error) {
    put(issueId, { step: null, error });
    return false;
  }
}
