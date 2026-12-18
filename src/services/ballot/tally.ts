// Opening ballots after the close. Anyone can do this: it needs the round's
// signature and what the contract already shows, nothing secret.
import { ballotMessage, choicesProblem, openingCommitment, type Poll } from './ballot.ts';
import { decodeSealedChoices } from './encoding.ts';
import { verifyMembership } from './proof.ts';
import { unseal } from './timelock.ts';

/** A ballot as the contract's `get_ballots` lists it; `number` is its place in that list, from 1. */
export interface CastBallot {
  number: number;
  commitment: Uint8Array;
  sealed_choices: Uint8Array;
  /** 0 sealed, 1 counted, 2 spoiled. */
  state: number;
  /** The ballot's serial number and proof, as the ledger keeps them: anyone can check the ballot again. */
  nullifier?: bigint;
  points?: bigint[];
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

/** What a recount found, against what the ledger reports (`agrees`). */
export interface Recount {
  /** Every ballot's proof holds, no serial number is used twice, and the counted and spoiled ballots open to the totals the ledger shows. */
  agrees: boolean;
  /** Ballots checked. */
  ballots: number;
}

/**
 * Checks a poll's result as any reader can, from what the ledger lists and the
 * round's signature: every ballot's proof against the roll's root, one ballot
 * per serial number, and each ballot the ledger says it counted or spoiled
 * opened again here and counted, and no ballot left sealed that opens. The
 * ledger's word is not needed for any of it.
 */
export async function recount(
  poll: Poll,
  ballots: readonly CastBallot[],
  signature: string,
  reported: { totals: readonly bigint[]; counted: number; spoiled: number },
  check: { root: bigint; verificationKey: unknown },
): Promise<Recount> {
  const serials = new Set<bigint>();
  const opened: Opening[] = [];
  let agrees = true;
  for (const ballot of ballots) {
    const { nullifier, points } = ballot;
    if (nullifier === undefined || !points || serials.has(nullifier)) {
      agrees = false;
      continue;
    }
    serials.add(nullifier);
    const message = ballotMessage(ballot.commitment, ballot.sealed_choices);
    if (!(await verifyMembership(check.verificationKey, { root: check.root, nullifier, points, message, scope: poll.scope }))) agrees = false;
    const opening = await readOpening(poll, ballot, signature);
    // Still sealed on the ledger: fine only if it does not open (a voter who sealed something else).
    // One that opens here was left out of the count, by whoever kept it from being opened.
    if (ballot.state === 0) {
      if (opening) agrees = false;
      continue;
    }
    // The ledger opened it: so must this reader, and to the same verdict.
    if (!opening || (choicesProblem(poll, opening.choices) === null) !== (ballot.state === 1)) agrees = false;
    else opened.push(opening);
  }
  const mine = countOpenings(poll, opened);
  if (mine.counted !== reported.counted || mine.spoiled !== reported.spoiled || mine.totals.some((v, i) => v !== reported.totals[i])) agrees = false;
  return { agrees, ballots: ballots.length };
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
