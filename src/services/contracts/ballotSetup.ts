// What setting up a secret vote needs besides the ballot itself
// (secretBallot.ts setUpSecretVote): why one stopped, what each ballot box
// said, and what an unfinished one left on this device. No network here.

/**
 * Why a set-up stopped:
 * - `running`: another tab of this browser is setting this vote up, or starting it;
 * - `alreadySetUp`: the issue has its secret ballot; `nowOpen`: its vote was made an open one meanwhile;
 *   `votedFirst`: someone voted in the open; `changed`: the solutions on the ballot changed;
 * - `boxNotAllowed`, `boxFull`, `boxRefused`: a ballot box said no, for good until its keeper changes something;
 * - `boxSilent`: a box has not said yes, and may still;
 * - `tooSoon`: too little time is left before the close; `tooMany`: more solutions than a ballot holds.
 */
export type SetUpWhy =
  | 'running' | 'alreadySetUp' | 'nowOpen' | 'votedFirst' | 'changed'
  | 'boxNotAllowed' | 'boxFull' | 'boxRefused' | 'boxSilent'
  | 'tooSoon' | 'tooMany';

export class SetUpStopped extends Error {
  readonly why: SetUpWhy;
  /** The ballot boxes it is about, by address. */
  readonly boxes: readonly string[];
  constructor(why: SetUpWhy, message: string, boxes: readonly string[] = []) {
    super(message);
    this.name = 'SetUpStopped';
    this.why = why;
    this.boxes = boxes;
  }
}

/** The most solutions a secret ballot holds (SecretBallot.sol, MAX_OPTIONS). */
export const MAX_SECRET_SOLUTIONS = 64;

/** The shortest vote the set-up card takes, counted from the press of the button. */
export const MIN_OPEN_SECONDS = 600;
/** The least that must be left when the poll is opened: the set-up itself takes minutes. */
export const MIN_LEFT_SECONDS = 300;

/** Whether a closing time (seconds) still leaves time to vote at `now` (ms). */
export const closeFits = (closesAt: number, now: number, least = MIN_OPEN_SECONDS): boolean =>
  Number.isFinite(closesAt) && closesAt > now / 1000 + least;

/** A ballot box's answer to being asked to carry a ballot: its HTTP status, 0 when none came. */
export interface BoxSaid {
  ok: boolean;
  status: number;
}

/** What a box's answer means when it is a definite no; null for a yes, a passing fault or silence. */
export function refusalOf(said: BoxSaid): SetUpWhy | null {
  if (said.ok) return null;
  if (said.status === 403) return 'boxNotAllowed';
  if (said.status === 409) return 'boxFull';
  return said.status === 400 ? 'boxRefused' : null;
}

/**
 * Waits until every box has agreed. Fails as soon as one definitely refuses,
 * naming it. A box that did not answer, or was busy, is asked once more
 * (`again`); if that brings no yes either, fails with `boxSilent`.
 */
export async function everyBoxAgrees(
  boxes: readonly string[],
  asked: readonly Promise<BoxSaid>[],
  again: (url: string) => Promise<BoxSaid>,
  pauseMs = 5000,
): Promise<void> {
  const refused = (url: string, said: BoxSaid): void => {
    const why = refusalOf(said);
    if (why) throw new SetUpStopped(why, `The ballot box ${url} does not carry this vote (${said.status})`, [url]);
  };
  const agreed = await Promise.all(boxes.map(async (url, i) => {
    const first = await asked[i];
    refused(url, first);
    if (first.ok) return true;
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
    const second = await again(url);
    refused(url, second);
    return second.ok;
  }));
  const silent = boxes.filter((_, i) => !agreed[i]);
  if (silent.length > 0) throw new SetUpStopped('boxSilent', `No yes yet from ${silent.join(', ')}`, silent);
}

// ─── What an unfinished set-up left ─────────────────────────────────────────
// The ballot contract is kept by issue from the moment its voter list is
// written until the issue is linked to it, so a set-up that was cut off goes on
// with it instead of leaving it behind. Only its address is kept: what is in it
// is read from the contract again.

export interface MadeBallot {
  contract: string;
  server: string;
  agent: string;
  /** Seconds: the close its poll was opened with; null while no poll was opened. */
  closesAt: number | null;
}

const madeName = (initiativeId: string): string => `gloki.secretSetup.made.${initiativeId}`;

export function madeBallot(initiativeId: string): MadeBallot | null {
  try {
    const v = JSON.parse(localStorage.getItem(madeName(initiativeId)) ?? 'null') as Partial<MadeBallot> | null;
    const fits = !!v && typeof v.contract === 'string' && typeof v.server === 'string' && typeof v.agent === 'string' &&
      (v.closesAt === null || typeof v.closesAt === 'number');
    return fits ? (v as MadeBallot) : null;
  } catch {
    return null;
  }
}

export function keepMadeBallot(initiativeId: string, made: MadeBallot | null): void {
  try {
    if (made) localStorage.setItem(madeName(initiativeId), JSON.stringify(made));
    else localStorage.removeItem(madeName(initiativeId));
  } catch { /* storage off: a set-up that is cut off starts again */ }
}
