// Opening ballots after the close. Anyone can do this: it needs the round's
// signature and what the contract already shows, nothing secret.
import { choicesProblem, openingCommitment, type Poll } from './ballot.ts';
import { decodeSealedChoices } from './encoding.ts';
import { unseal } from './timelock.ts';

/** A ballot as the contract's `get_ballots` lists it; `number` is its place in that list, from 1. */
export interface CastBallot {
  number: number;
  commitment: Uint8Array;
  sealed_choices: Uint8Array;
  /** 0 sealed, 1 counted, 2 spoiled. */
  state: number;
}

export interface Opening {
  number: number;
  choices: bigint[];
  salt: Uint8Array;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Decrypts every still-sealed ballot with the round's signature. `openings`
 * are the ones whose sealed text matches their commitment: the contract will
 * accept each of them. `unreadable` lists ballots nobody but their voter can open.
 */
export async function openBallots(poll: Poll, ballots: readonly CastBallot[], signature: string): Promise<{ openings: Opening[]; unreadable: number[] }> {
  const openings: Opening[] = [];
  const unreadable: number[] = [];
  for (const ballot of ballots) {
    if (ballot.state !== 0) continue;
    const opening = await readOpening(poll, ballot, signature);
    if (opening) openings.push(opening);
    else unreadable.push(ballot.number);
  }
  return { openings, unreadable };
}

async function readOpening(poll: Poll, ballot: CastBallot, signature: string): Promise<Opening | null> {
  const payload = await unseal(ballot.sealed_choices, poll.timelock, signature);
  if (!payload) return null;
  try {
    const { choices, salt } = decodeSealedChoices(payload, poll.options);
    if (!same(openingCommitment(poll.scope, choices, salt), ballot.commitment)) return null;
    return { number: ballot.number, choices, salt };
  } catch {
    return null;
  }
}

/** The arguments of the contract's `open_ballots` for a set of openings. */
export function openingArguments(openings: readonly Opening[]): { ballot_numbers: number[]; choices: bigint[]; salts: Uint8Array[] } {
  return {
    ballot_numbers: openings.map((o) => o.number),
    choices: openings.flatMap((o) => o.choices),
    salts: openings.map((o) => o.salt),
  };
}

/** The count the contract will reach for these openings, to compare with what it reports. */
export function countOpenings(poll: Poll, openings: readonly Opening[]): { totals: bigint[]; counted: number; spoiled: number } {
  const totals = Array.from({ length: poll.options }, () => 0n);
  let counted = 0;
  let spoiled = 0;
  for (const { choices } of openings) {
    if (choicesProblem(poll, choices)) {
      spoiled++;
      continue;
    }
    choices.forEach((v, i) => (totals[i] += v));
    counted++;
  }
  return { totals, counted, spoiled };
}
