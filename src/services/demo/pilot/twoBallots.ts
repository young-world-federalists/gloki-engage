// The round's two polls in the demo layer (W3): no boxes, no proofs, the same
// states and the same waits in miniature. Implements `TwoBallotsApi`.
import type { BallotLink, BallotReceipt, BoxCheck, RecountVerdict, RoundRef, RoundResult, SendOptions, SendOutcome, SendProgress, TwoBallotChoices, TwoBallotSetup, TwoBallotState } from '../../pilot/types';
import { notBuilt } from '../../pilot/notBuilt';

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
