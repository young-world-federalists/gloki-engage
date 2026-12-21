// The round's two secret polls on the real network (W2): one `SecretBallot`
// contract, poll 1 the deciding method, poll 2 the comparison (docs/PILOT.md,
// decision 6). Built on src/services/contracts/secretBallot.ts; every ballot
// rule in CLAUDE.md holds here. Implements `TwoBallotsApi` (types.ts).
import type { BallotKind, BallotLink, BallotReceipt, BoxCheck, RecountVerdict, RoundRef, RoundResult, SendOptions, SendOutcome, SendProgress, TwoBallotChoices, TwoBallotSetup, TwoBallotState } from '../types';
import { notBuilt } from '../notBuilt';

export async function setUpTwoBallots(ref: RoundRef, setup: TwoBallotSetup): Promise<BallotLink> {
  return notBuilt('setUpTwoBallots', ref, setup);
}

export async function readTwoBallots(ref: RoundRef): Promise<TwoBallotState> {
  return notBuilt('readTwoBallots', ref);
}

export async function checkBoxes(ref: RoundRef): Promise<BoxCheck> {
  return notBuilt('checkBoxes', ref);
}

export async function sendBallots(
  ref: RoundRef,
  choices: TwoBallotChoices,
  onProgress: (progress: SendProgress) => void,
  options?: SendOptions,
): Promise<SendOutcome> {
  return notBuilt('sendBallots', ref, choices, onProgress, options);
}

export async function myReceipts(ref: RoundRef): Promise<BallotReceipt[]> {
  return notBuilt('myReceipts', ref);
}

export async function openBallots(ref: RoundRef): Promise<void> {
  return notBuilt('openBallots', ref);
}

export async function readResult(ref: RoundRef): Promise<RoundResult | null> {
  return notBuilt('readResult', ref);
}

export async function recount(ref: RoundRef): Promise<RecountVerdict> {
  return notBuilt('recount', ref);
}

// ─── Unsigned reads for the published record (record.ts): no session, no community pass ───

/** The result of a finished vote, read by anyone: `decides` is the deciding poll's method. */
export async function publicCount(link: BallotLink, decides: BallotKind): Promise<RoundResult> {
  return notBuilt('publicCount', link, decides);
}

/** This browser's own recount of both polls. */
export async function publicRecount(link: BallotLink): Promise<RecountVerdict> {
  return notBuilt('publicRecount', link);
}

/** The deciding poll's labels, in ballot order. */
export async function publicLabels(link: BallotLink): Promise<string[]> {
  return notBuilt('publicLabels', link);
}
